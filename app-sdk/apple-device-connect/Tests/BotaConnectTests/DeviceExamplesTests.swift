import BotaAppSDK
import Foundation
import Testing
@testable import BotaConnect

private let sampleDevice = ConnectedDevice(id: "peripheral", serialNumber: "SYNTHETIC-1", deviceType: .botaPin4G,
                                          firmwareVersion: "1.0.17", isProvisioned: false,
                                          connectionState: .connected, mtu: 185)
private let owner = BindingBackend.Owner(deviceID: "dev_sample", generation: 7)
private let nonce = String(repeating: "01", count: 16)

@Test func firmwareStatusTracksOnlyTheRequestedAssignment() async throws {
    let update = DeviceExamples.FirmwareAssignment(owner: owner, serial: sampleDevice.serialNumber,
                                                   id: "ota_one", releaseID: "fw_two", version: "1.0.18")
    for state in ["pending", "delivered", "applied", "failed", "cancelled"] {
        let actual = try await update.status(isCurrent: { true }) { current in
            #expect(current == owner)
            return Data(#"{"data":{"id":"ota_one","device_id":"dev_sample","firmware_release_id":"fw_two","status":"\#(state)"}}"#.utf8)
        }
        #expect(actual.rawValue == state)
    }
    #expect(throws: ScenarioError.notConfirmed) { try update.checkInstalled(on: sampleDevice) }
    let applied = #"{"data":{"id":"ota_one","device_id":"dev_sample","firmware_release_id":"fw_two","status":"applied"}}"#
    for response in [#"{"data":null}"#] + ["ota_one", "dev_sample", "fw_two"].map({ applied.replacingOccurrences(of: $0, with: "other") }) {
        await #expect(throws: ScenarioError.stale) {
            try await update.status(isCurrent: { true }) { _ in Data(response.utf8) }
        }
    }
    await #expect(throws: ScenarioError.stale) {
        try await update.status(isCurrent: { false }) { _ in Issue.record("Stale account queried"); return Data() }
    }
}

private actor Trace {
    private(set) var values: [String] = []
    func append(_ value: String) { values.append(value) }
}

@Test func provisioningUsesObservedFieldsAndOnlyAnOpaqueEnvelope() async throws {
    let id = UUID()
    let saved = Trace()
    var envelope = Data(repeating: 0xfb, count: 232)
    envelope[0] = 0xff
    let encoded = envelope.base64EncodedString().replacingOccurrences(of: "/", with: "_")
        .replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "=", with: "")
    let backend = BindingBackend { path, data in
        #expect(path == "/api/pairings")
        let body = try #require(JSONSerialization.jsonObject(with: data ?? Data()) as? [String: Any])
        #expect(body["serial_number"] as? String == sampleDevice.serialNumber)
        #expect(body["firmware_version"] as? String == sampleDevice.firmwareVersion)
        #expect(body["model"] as? String == "bota_pin")
        #expect(body["has_credential"] as? Bool == false)
        #expect(body["pk_d"] as? String == String(repeating: "0a", count: 64))
        #expect(body.count == 5)
        return try JSONEncoder().encode(["pairing_id": id.uuidString, "credential_envelope": encoded,
                                         "expires_at": "2099-01-01T00:00:00.000Z"])
    }
    let material = try await backend.prepare(.init(serialNumber: sampleDevice.serialNumber,
                                                    nonce: Data(repeating: 1, count: 16),
                                                    devicePublicKey: Data(repeating: 10, count: 64)),
                                             for: sampleDevice, check: {}) { await saved.append($0.uuidString) }
    #expect(await saved.values == [id.uuidString])
    #expect(material.credentialEnvelope == envelope)
    #expect(material.deviceToken.isEmpty)
    #expect(material.mtu == 185)
}

@Test func provisioningRejectsWrongSerialBeforeRequestAndExpiredDataBeforeInstall() async throws {
    let requests = Trace()
    let attempt = UUID()
    let backend = BindingBackend { path, _ in
        await requests.append(path)
        if path.hasSuffix("/abort") { return Data() }
        return try JSONEncoder().encode(["pairing_id": attempt.uuidString, "credential_envelope": "expired",
                                         "expires_at": "2001-01-01T00:00:00Z"])
    }
    for serial in ["other", sampleDevice.serialNumber] {
        await #expect(throws: ScenarioError.self) {
            try await backend.prepare(.init(serialNumber: serial, nonce: Data(repeating: 1, count: 16),
                                            devicePublicKey: Data(repeating: 10, count: 64)), for: sampleDevice,
                                      check: {}, remember: { _ in })
        }
    }
    #expect(await requests.values == ["/api/pairings", "/api/pairings/\(attempt.uuidString.lowercased())/abort"])
}

@Test func confirmationRetainsTheSignedCountryReplyAndExactAttempt() async throws {
    let id = UUID()
    let data = Data(#"{"state":"paired","device_id":"dev_sample","binding_generation":7,"country_config":{"protocol_version":1}}"#.utf8)
    let backend = BindingBackend { path, body in
        #expect(path == "/api/pairings/\(id.uuidString.lowercased())/confirm")
        #expect(body == Data("{}".utf8))
        return data
    }
    let response = try await backend.confirm(id)
    #expect(response.owner == owner)
    #expect(response.response == data)
}

@Test func foreignOwnersAndInvalidSerialNeverReachDeviceRoutes() async throws {
    let calls = Trace()
    let backend = BindingBackend { path, _ in
        await calls.append(path)
        return Data(#"{"state":"unavailable","device_id":null}"#.utf8)
    }
    for serial in ["bad?key=value", sampleDevice.serialNumber] {
        await #expect(throws: ScenarioError.self) { try await backend.lookup(serial: serial) }
    }
    #expect(await calls.values == ["/api/devices?serial_number=SYNTHETIC-1"])
}

private actor UnbindProxy {
    var calls: [String] = []
    var generation = 7
    let switchGeneration: Bool

    init(switchGeneration: Bool = false) { self.switchGeneration = switchGeneration }
    func request(_ path: String, _ body: Data?) throws -> Data {
        calls.append(path)
        switch path {
        case "/api/devices?serial_number=SYNTHETIC-1":
            #expect(body == nil)
            return Data(#"{"state":"yours","device_id":"dev_sample","binding_generation":\#(generation)}"#.utf8)
        case "/api/devices/dev_sample/grant":
            #expect(try JSONDecoder().decode([String: String].self, from: body ?? Data()) == ["nonce_d": nonce])
            if switchGeneration { generation += 1 }
            return Data(#"{"grant_blob":"synthetic"}"#.utf8)
        case "/api/devices/dev_sample/unpair":
            #expect(body == Data("{}".utf8))
            return Data(#"{"state":"unpaired"}"#.utf8)
        default: throw ScenarioError.invalidReply
        }
    }

    func remove(_ value: String, success: Bool) -> DeprovisionResult {
        #expect(value == "synthetic")
        calls.append("device")
        return DeprovisionResult(success: success)
    }
}

@Test func unbindRequiresMatchingGrantScopeAndSuccessfulDeviceResult() async throws {
    for changed in [false, true] {
        let proxy = UnbindProxy(switchGeneration: changed)
        let backend = BindingBackend(request: { try await proxy.request($0, $1) })
        await #expect(throws: ScenarioError.self) {
            try await backend.unbind(owner, serial: sampleDevice.serialNumber, nonce: nonce, check: {}) {
                await proxy.remove($0, success: false)
            }
        }
        let calls = await proxy.calls
        #expect(calls.contains("device") == !changed)
        #expect(!calls.contains("/api/devices/dev_sample/unpair"))
    }
}

@Test func unbindClearsCloudOnlyAfterDeviceAndRecheck() async throws {
    let proxy = UnbindProxy()
    try await BindingBackend(request: { try await proxy.request($0, $1) }).unbind(owner, serial: sampleDevice.serialNumber, nonce: nonce, check: {}) {
        await proxy.remove($0, success: true)
    }
    let calls = await proxy.calls
    #expect(calls.suffix(3) == ["device", "/api/devices?serial_number=SYNTHETIC-1", "/api/devices/dev_sample/unpair"])
}

@Test func reconnectLimitsRetriesAndReleasesWrongSerial() async throws {
    let calls = Trace()
    await #expect(throws: BotaSDKError.self) {
        try await DeviceExamples.reconnect(serial: sampleDevice.serialNumber, isCurrent: { true }, connect: {
            await calls.append("connect")
            throw BotaSDKError(code: .connectionFailed, operation: .reconnect, retryable: true, detail: "test")
        }, release: {}, wait: { await calls.append(String($0)) })
    }
    #expect(await calls.values == ["connect", "1000000000", "connect", "2000000000", "connect"])
    await #expect(throws: ScenarioError.stale) {
        try await DeviceExamples.reconnect(serial: "another", isCurrent: { true }, connect: { sampleDevice },
                                           release: { await calls.append("disconnect") }, wait: { _ in })
    }
    #expect(await calls.values.last == "disconnect")
}

@Test func manualDisconnectAndPermanentErrorPreventReconnectRetries() async throws {
    let calls = Trace()
    for allowed in [false, true] {
        await #expect(throws: (any Error).self) {
            try await DeviceExamples.reconnect(serial: sampleDevice.serialNumber, isCurrent: { allowed }, connect: {
                await calls.append("connect")
                throw BotaSDKError(code: .identityMismatch, operation: .reconnect, retryable: false, detail: "test")
            }, release: {}, wait: { _ in await calls.append("wait") })
        }
    }
    #expect(await calls.values == ["connect"])
}

@Test func recordedSelectionAndDiagnosticAcknowledgmentsCannotCrossTargets() throws {
    let selected = EncryptedUploadV2Recording(uuid: UUID().uuidString, generation: 1, ciphertextLength: 100,
                                               ciphertextSHA256: Data(repeating: 0, count: 32))
    let replacement = EncryptedUploadV2Recording(uuid: selected.uuid, generation: 2, ciphertextLength: 100,
                                                  ciphertextSHA256: selected.ciphertextSHA256)
    try DeviceExamples.verifySelection(selected, in: [selected])
    for rows in [[replacement], [selected, replacement], []] {
        #expect(throws: ScenarioError.stale) { try DeviceExamples.verifySelection(selected, in: rows) }
    }
    try DeviceExamples.validateAcceptedIDs(["a"], offered: ["a", "b"])
    for ids in [["foreign"], ["a", "a"]] {
        #expect(throws: ScenarioError.invalidReply) { try DeviceExamples.validateAcceptedIDs(ids, offered: ["a"]) }
    }
}

@Test func stopRequiresTheSameActiveRecordingAndIdleGateBlocksTransfersAndOTA() throws {
    let state = RecordingState(active: true, recordingID: "selected")
    try DeviceExamples.RecordingAction.stop(recordingID: "selected").validate(state)
    #expect(throws: ScenarioError.stale) { try DeviceExamples.RecordingAction.stop(recordingID: "changed").validate(state) }
    #expect(throws: ScenarioError.busy) { try DeviceExamples.RecordingAction.start.validate(state) }
    var status = DeviceStatus(batteryLevel: 90, storageTotalMb: 100, storageUsedMb: 1, state: .known(.idle),
                              pendingRecordings: 0, lastTimeSyncAt: nil, flags: .init(
                                charging: false, lowBattery: false, storageFull: false,
                                wifiConnected: false, lteConnected: false, syncActive: false
                              ), timestamp: 0, lteStatus: .known(.off))
    try DeviceExamples.admitIdle(status)
    for state in [WireValue<DeviceState>.known(.syncing), .known(.uploading), .known(.ota), .unknown(99)] {
        status.state = state
        #expect(throws: ScenarioError.busy) { try DeviceExamples.admitIdle(status) }
    }
    status.state = .known(.idle)
    status.flags.syncActive = true
    #expect(throws: ScenarioError.busy) { try DeviceExamples.admitIdle(status) }
}

@Test func disconnectedPublishedSDKCannotOpenAnAuthorizedExample() async throws {
    let client = BotaDeviceClient()
    let backend = BindingBackend { _, _ in Issue.record("No request before verified connection"); return Data() }
    await #expect(throws: ScenarioError.stale) {
        try await DeviceExamples(client: client, device: sampleDevice, expectedSerial: sampleDevice.serialNumber,
                                 backend: backend, isCurrent: { true }, save: { _ in })
    }
}

@Test func staleAccountCannotAbortOrInstallAnotherUsersAttempt() async throws {
    let calls = Trace()
    let backend = BindingBackend { path, _ in
        await calls.append(path)
        return try JSONEncoder().encode(["pairing_id": UUID().uuidString, "credential_envelope": "expired",
                                         "expires_at": "2001-01-01T00:00:00Z"])
    }
    let request = ProvisioningMaterialRequest(serialNumber: sampleDevice.serialNumber,
                                              nonce: Data(repeating: 1, count: 16),
                                              devicePublicKey: Data(repeating: 10, count: 64))
    await #expect(throws: ScenarioError.stale) {
        try await backend.prepare(request, for: sampleDevice, check: {
            if await !calls.values.isEmpty { throw ScenarioError.stale }
        }, remember: { _ in })
    }
    #expect(await calls.values == ["/api/pairings"])
}

#if BOTA_LOCAL_WIFI
@Test func localPreviewOnlyAcceptsTheChosenRemovableProfileAndCoherentActivity() throws {
    let profile = SavedWiFiNetwork(reference: 1, source: "personal", isCurrent: false, canForget: true, ssid: "Home")
    let managed = SavedWiFiNetwork(reference: 2, source: "managed", isCurrent: false, canForget: false, ssid: "Home")
    let snapshot = SavedWiFiList(snapshotID: "2", networks: [profile, managed])
    try DeviceExamples.validateRemoval(snapshot, selected: profile, confirmed: true)
    #expect(throws: ScenarioError.notAuthorized) { try DeviceExamples.validateRemoval(snapshot, selected: managed, confirmed: true) }
    #expect(throws: ScenarioError.notAuthorized) { try DeviceExamples.validateRemoval(snapshot, selected: profile, confirmed: false) }
    let paused = RecordingActivity(state: "paused", recordingUUID: "chosen", mediaDurationMs: 0, pauseSupported: true)
    try DeviceExamples.RecordingAction.resume(recordingID: "chosen").validateActivity(paused)
    #expect(throws: ScenarioError.stale) { try DeviceExamples.RecordingAction.resume(recordingID: "other").validateActivity(paused) }
    #expect(throws: ScenarioError.stale) { try DeviceExamples.RecordingAction.pause(recordingID: "chosen").validateActivity(paused) }
}
#endif

#if BOTA_LOCAL_WIFI
@Test func handoverScopeIsStableForRecoveryAndCannotCrossBindingOrMarkedRecordings() throws {
    let operation = UUID()
    func scope(_ generation: UInt64, marked: Bool = false) throws -> String {
        let recording = EncryptedUploadV2Recording(uuid: "00000000-0000-0000-0000-000000000001", generation: 5,
            ciphertextLength: 500, ciphertextSHA256: Data(count: 32), markersRequired: marked)
        return try DeviceExamples.offlineScope(accountProject: "customer-7", serial: sampleDevice.serialNumber,
            owner: .init(deviceID: owner.deviceID, generation: generation), recording: recording, operationID: operation)
    }
    #expect(try scope(1) == scope(1))
    #expect(try scope(1) != scope(2))
    #expect(throws: ScenarioError.unsupported) { try scope(1, marked: true) }
}
#endif
