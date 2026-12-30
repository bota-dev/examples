import BotaAppSDK
import Foundation

extension DeviceExamples {
    /// Start only after unexpected loss. The app owns the foreground lease and user sign-in.
    static func autoReconnect(client: BotaDeviceClient, previous: ConnectedDevice,
                              isCurrent: @Sendable () -> Bool) async throws -> ConnectedDevice {
        try await reconnect(serial: previous.serialNumber, isCurrent: isCurrent, connect: {
            try await client.devices.reconnect(serialNumber: previous.serialNumber,
                                                hint: DeviceReconnectHint(storedPeripheralID: previous.id))
        }, release: { try await client.devices.disconnect() },
        wait: { try await Task.sleep(nanoseconds: $0) })
    }

    static func reconnect(serial: String, isCurrent: @Sendable () -> Bool,
                          connect: @Sendable () async throws -> ConnectedDevice,
                          release: @Sendable () async throws -> Void,
                          wait: @Sendable (UInt64) async throws -> Void) async throws -> ConnectedDevice {
        guard !serial.isEmpty else { throw ScenarioError.stale }
        for attempt in 0...2 {
            try Task.checkCancellation()
            guard isCurrent() else { throw ScenarioError.stale }
            let connected: ConnectedDevice
            do { connected = try await connect() }
            catch let error as BotaSDKError where attempt < 2 && error.retryable &&
                [.deviceNotFound, .connectionFailed, .notConnected, .timeout].contains(error.code) {
                guard isCurrent() else { throw ScenarioError.stale }
                try await wait(UInt64(attempt + 1) * 1_000_000_000)
                continue
            }
            guard isCurrent(), !Task.isCancelled, connected.serialNumber == serial else {
                try await release()
                throw ScenarioError.stale
            }
            return connected
        }
        throw ScenarioError.stale
    }

    func status() async throws -> DeviceStatus {
        try await check()
        let value = try await client.devices.readStatus()
        try await check()
        return value
    }

    static func admitIdle(_ value: DeviceStatus) throws {
        guard !value.flags.syncActive, value.state == .known(.idle) || value.state == .known(.charging)
        else { throw ScenarioError.busy }
    }

    func requireIdle() async throws { try Self.admitIdle(await status()) }

    /// The caller must already have verified a matching signed country result for this connection.
    func scanWiFi(_ owner: BindingBackend.Owner, countryApplied: Bool) async throws -> [WiFiScanNetwork] {
        guard countryApplied else { throw ScenarioError.notConfirmed }
        try await verify(owner)
        try await requireIdle()
        let result = try await client.wifi.scanNetworks(device)
        try await check()
        return result.networks
    }

    /// Run in an owned task. Cancel and await it before leaving the screen or changing connections.
    @MainActor
    func watchWiFi(_ owner: BindingBackend.Owner, update: (WiFiStatusInfo?) -> Void) async throws {
        defer { if isCurrent() { update(nil) } }
        try await verify(owner)
        let snapshot = try await client.wifi.readStatus(device)
        try await check()
        update(snapshot)
        for try await value in try await client.wifi.statusUpdates(device) {
            try await check()
            update(value)
        }
    }

    /// Forward the fresh snapshot and SDK metadata through an authenticated application endpoint.
    /// Session metadata is diagnostic. Ownership still comes from the application backend.
    func heartbeat(_ owner: BindingBackend.Owner,
                   send: @Sendable (BindingBackend.Owner, Data) async throws -> Void) async throws {
        try await verify(owner)
        let snapshot = try await status()
        let context = try await check()
        let body = try JSONSerialization.data(withJSONObject: [
            "connection_type": ["ble"], "firmware_version": device.firmwareVersion,
            "battery_percent": snapshot.batteryLevel, "pending_recordings": snapshot.pendingRecordings,
            "client_context": [
                "schema_version": context.schemaVersion, "platform": context.platform,
                "session_id": context.sessionID, "sequence": context.sequence,
                "sdk_package": context.sdkPackage, "sdk_version": context.sdkVersion,
                "binding_generation": owner.generation,
            ] as [String: Any],
        ] as [String: Any])
        try await send(owner, body)
        try await check()
    }

    /// Edit one field on a known supported settings version. Preserve other radio and heartbeat options.
    func changeWiFiIdleTimeout(_ owner: BindingBackend.Owner, seconds: Int) async throws {
        guard (10...2540).contains(seconds), seconds.isMultiple(of: 10) else { throw ScenarioError.invalidReply }
        try await verify(owner)
        var settings = try await client.provisioning.readConnectionSettings(from: device)
        try await check()
        settings.powerManagement.wifiIdleTimeoutSeconds = seconds
        let desired = settings.normalized(for: device.deviceType)
        try await save(.settings(owner, desired))
        try await requireIdle()
        try await client.provisioning.writeConnectionSettings(desired, to: device)
        try await check()
        let actual = try await client.provisioning.readConnectionSettings(from: device)
        try await check()
        guard actual == desired else { throw ScenarioError.notConfirmed }
    }

    /// Require an explicit destructive-action confirmation for this serial and binding.
    /// The app's durable command record must reject duplicate or unresolved resets.
    func reset(_ owner: BindingBackend.Owner, confirmedSerial: String, commandID: String,
               persist: @escaping FactoryResetResultPersister,
               grant: @escaping FactoryResetGrantProvider) async throws -> FactoryResetCompletion {
        guard confirmedSerial == device.serialNumber, !commandID.isEmpty, owner.generation <= UInt32.max
        else { throw ScenarioError.notAuthorized }
        try await verify(owner)
        try await requireIdle()
        try await save(.reset(owner, commandID))
        try await check()
        return try await client.factoryReset.factoryReset(
            device, commandID: commandID, grantID: UUID().uuidString, bindingGeneration: owner.generation,
            persistResult: { result in
                guard result.commandID == commandID, result.bindingGeneration == owner.generation else { throw ScenarioError.stale }
                // Persist under the captured owner even if the UI was dismissed during the reset.
                try await persist(result)
            }
        ) { request in
            guard request.serialNumber == device.serialNumber, request.commandID == commandID,
                  request.bindingGeneration == owner.generation else { throw ScenarioError.stale }
            try await check()
            let envelope = try await grant(request)
            try await check()
            return envelope
        }
    }

    /// Receipt-only recovery. Use the original journal scope even if the device is now unpaired.
    func resumeResetReceipt(_ owner: BindingBackend.Owner, commandID: String,
                            persist: @escaping FactoryResetResultPersister) async throws -> FactoryResetCompletion? {
        try await check()
        return try await client.factoryReset.resumePendingFactoryReset(
            device, currentBindingGeneration: owner.generation
        ) { result in
            guard result.commandID == commandID, result.bindingGeneration == owner.generation else { throw ScenarioError.stale }
            try await persist(result)
        }
    }

    /// Stop automatic reconnect first. Your backend queues one approved Wi-Fi/cellular
    /// assignment and returns its ID. Never repeat the POST to recover a lost response.
    func requestFirmware(_ owner: BindingBackend.Owner, releaseID: String, version: String,
                         assign: @Sendable (BindingBackend.Owner, String) async throws -> String) async throws -> FirmwareAssignment {
        guard releaseID.range(of: #"^fw_[a-zA-Z0-9]{1,64}\z"#, options: .regularExpression) != nil,
              !version.isEmpty, version != device.firmwareVersion else { throw ScenarioError.invalidReply }
        try await verify(owner)
        try await requireIdle()
        try await save(.firmware(owner, releaseID, version))
        try await check()
        let id = try await assign(owner, releaseID)
        guard id.range(of: #"^ota_[a-zA-Z0-9]{1,64}\z"#, options: .regularExpression) != nil
        else { throw ScenarioError.invalidReply }
        let assignment = FirmwareAssignment(owner: owner, serial: device.serialNumber, id: id,
                                            releaseID: releaseID, version: version)
        try await save(.assigned(assignment))
        try await check()
        try await client.devices.disconnect() // Delivery requires the device's own heartbeat.
        return assignment
    }

    struct FirmwareAssignment: Sendable {
        let owner: BindingBackend.Owner
        let serial, id, releaseID, version: String
        enum State: String, Decodable, Sendable { case pending, delivered, applied, failed, cancelled }
        private struct Latest: Decodable {
            struct Row: Decodable {
                let id, device_id, firmware_release_id: String
                let status: State
            }
            let data: Row?
        }

        /// Poll once through your backend. Check account and binding scope independently of BLE.
        func status(isCurrent: @Sendable () -> Bool,
                    latest: @Sendable (BindingBackend.Owner) async throws -> Data) async throws -> State {
            try Task.checkCancellation()
            guard isCurrent() else { throw ScenarioError.stale }
            let response = try await latest(owner)
            try Task.checkCancellation()
            guard isCurrent(), let row = try JSONDecoder().decode(Latest.self, from: response).data,
                  row.id == id, row.device_id == owner.deviceID, row.firmware_release_id == releaseID
            else { throw ScenarioError.stale }
            return row.status
        }

        func checkInstalled(on device: ConnectedDevice) throws {
            guard device.serialNumber == serial else { throw ScenarioError.stale }
            guard device.firmwareVersion == version else { throw ScenarioError.notConfirmed }
        }
    }

    /// Call on a new connection after the assignment reports applied.
    func verifyInstalled(_ assignment: FirmwareAssignment,
                         latest: @Sendable (BindingBackend.Owner) async throws -> Data) async throws {
        try await verify(assignment.owner)
        guard try await assignment.status(isCurrent: isCurrent, latest: latest) == .applied
        else { throw ScenarioError.notConfirmed }
        try await check()
        try assignment.checkInstalled(on: device)
    }

    /// Count lines only. A support export requires explicit consent, redaction and protected storage.
    func monitorLogs(_ owner: BindingBackend.Owner, countChanged: (Int) -> Void) async throws {
        try await verify(owner)
        var count = 0
        do {
            for try await _ in try await client.logs.streamLogs(device) {
                try await check()
                count += 1
                countChanged(count)
            }
        } catch {
            try await client.logs.stop()
            throw error
        }
        try await client.logs.stop()
    }

    static func validateAcceptedIDs(_ ids: [String], offered: [String]) throws {
        guard Set(ids).count == ids.count, Set(ids).isSubset(of: Set(offered)) else { throw ScenarioError.invalidReply }
    }

    func diagnostics(_ owner: BindingBackend.Owner,
                     submit: @Sendable (BindingBackend.Owner, DeviceDiagnosticsBatch) async throws -> [String]) async throws {
        try await verify(owner)
        let batch = try await client.logs.readDiagnosticEvents(device)
        try await check()
        guard !batch.events.isEmpty else { return }
        let accepted = try await submit(owner, batch)
        try Self.validateAcceptedIDs(accepted, offered: batch.events.map(\.eventId))
        try await check()
        if !accepted.isEmpty {
            try await client.logs.acknowledgeDiagnosticEvents(device, acceptedEventIds: accepted)
            try await check()
        }
    }
}

#if BOTA_LOCAL_WIFI
extension DeviceExamples {
    /// One session per verified connection. The callback returns JSON for HTTP errors too.
    func openWiFi(_ owner: BindingBackend.Owner, confirmation: Data? = nil,
                  post: @escaping @Sendable (String, Data) async throws -> Data) async throws -> WiFiSetupSession {
        try await verify(owner)
        guard let generation = Int64(exactly: owner.generation) else { throw ScenarioError.stale }
        let session = try await client.wifi.setupSession(device, deviceID: owner.deviceID,
            bindingGeneration: generation, post: post, isCurrent: isCurrent)
        do {
            if let confirmation { try await session.onBound(confirmation) }
            else { try await session.onReconnect() }
            try await check()
            return session
        } catch {
            session.close()
            throw error
        }
    }

    static func validateRemoval(_ snapshot: SavedWiFiList, selected: SavedWiFiNetwork, confirmed: Bool) throws {
        guard confirmed, selected.source == "personal", selected.canForget,
              snapshot.networks.contains(where: { $0 == selected && $0.ssid.utf8.elementsEqual(selected.ssid.utf8) })
        else { throw ScenarioError.notAuthorized }
    }

    /// Render session.listSaved().networks, then pass the selected entry and original snapshot.
    func forgetWiFi(_ session: WiFiSetupSession, snapshot: SavedWiFiList,
                    selected: SavedWiFiNetwork, confirmed: Bool) async throws {
        try Self.validateRemoval(snapshot, selected: selected, confirmed: confirmed)
        try await check()
        let result = try await session.forget(snapshotID: snapshot.snapshotID,
                                              reference: selected.reference, ssid: selected.ssid)
        try await check()
        guard result == .success else { throw ScenarioError.refused }
    }

    /// Use the promoted release's exact UFW image, digest and fresh grant. Verify again after reboot.
    func updateOverBluetooth(_ owner: BindingBackend.Owner, releaseID: String, image: FirmwareImage, sha256: String,
                             grant: @escaping @Sendable (BindingBackend.Owner, String) async throws -> String,
                             progress: (FirmwareUpdateProgress) -> Void) async throws {
        guard !releaseID.isEmpty, image.version != device.firmwareVersion else { throw ScenarioError.invalidReply }
        try await verify(owner)
        try await requireIdle()
        try await save(.firmware(owner, releaseID, image.version))
        try await check()
        let events = try await client.ota.updateFirmware(device, image: image, sha256: sha256) {
            try await check()
            let fresh = try await grant(owner, releaseID)
            try await check()
            return fresh
        }
        var complete = false
        for try await event in events {
            try Task.checkCancellation()
            progress(event)
            if event.phase == .complete { complete = true }
        }
        guard complete else { throw ScenarioError.notConfirmed }
    }
}
#endif
