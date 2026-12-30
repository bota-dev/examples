import BotaAppSDK
import Foundation

enum ScenarioError: Error, Equatable {
    case stale, busy, notAuthorized, invalidReply, refused, unsupported, notConfirmed
}

/// Use the authenticated device-binding example backend. nil body means GET, Data means POST.
/// Scope the callback to one sign-in. Reject redirects, non-2xx responses and oversized bodies.
struct BindingBackend: Sendable {
    let request: @Sendable (_ path: String, _ body: Data?) async throws -> Data

    struct Owner: Equatable, Sendable {
        let deviceID: String
        let generation: UInt64
    }

    private struct Reply: Decodable {
        let state: String
        let device_id: String?
        let binding_generation: UInt64?

        func owner() throws -> Owner {
            guard let id = device_id, id.range(of: #"^dev_[a-zA-Z0-9]+\z"#, options: .regularExpression) != nil,
                  let generation = binding_generation, (1...9_007_199_254_740_991).contains(generation)
            else { throw ScenarioError.invalidReply }
            return Owner(deviceID: id, generation: generation)
        }
    }

    func lookup(serial: String) async throws -> Owner? {
        guard serial.range(of: #"^[A-Za-z0-9-]{4,64}\z"#, options: .regularExpression) != nil else { throw ScenarioError.stale }
        let data = try await request("/api/devices?serial_number=" + serial, nil)
        let response = try JSONDecoder().decode(Reply.self, from: data)
        switch response.state {
        case "available" where response.device_id == nil: return nil
        case "yours": return try response.owner()
        default: throw ScenarioError.notAuthorized
        }
    }

    /// Run only inside the SDK's provisioning callback. Never fetch a credential in advance.
    func prepare(_ input: ProvisioningMaterialRequest, for device: ConnectedDevice,
                 check: @Sendable () async throws -> Void,
                 remember: @Sendable (UUID) async throws -> Void) async throws -> ProvisioningMaterial {
        guard input.serialNumber == device.serialNumber, input.devicePublicKey.count == 64,
              input.nonce.count == 16, input.nonce.contains(where: { $0 != 0 }),
              (23...517).contains(device.mtu), !device.firmwareVersion.isEmpty else { throw ScenarioError.stale }
        let model: String
        switch device.deviceType {
        case .botaPin, .botaPin4G: model = "bota_pin"
        case .botaNote: model = "bota_note"
        case .unknown: throw ScenarioError.unsupported
        }
        let body = try JSONSerialization.data(withJSONObject: [
            "serial_number": device.serialNumber, "model": model, "firmware_version": device.firmwareVersion,
            "pk_d": input.devicePublicKey.map { String(format: "%02x", $0) }.joined(), "has_credential": false,
        ] as [String: Any])
        try await check()
        let data = try await request("/api/pairings", body)
        let reply = try JSONDecoder().decode(Prepared.self, from: data)
        // This catch ends BEFORE the SDK receives the envelope. A lost install or confirm must
        // never enter it. If the scope has changed, let the original attempt expire instead.
        do {
            try await remember(reply.pairing_id)
            let material = try decodeMaterial(reply, mtu: device.mtu)
            try await check()
            return material
        } catch {
            try await check()
            let path = "/api/pairings/\(reply.pairing_id.uuidString.lowercased())/abort"
            _ = try await request(path, Data("{}".utf8))
            throw error
        }
    }

    private struct Prepared: Decodable { let pairing_id: UUID; let credential_envelope: String; let expires_at: String }

    private func decodeMaterial(_ reply: Prepared, mtu: Int) throws -> ProvisioningMaterial {
        let parser = ISO8601DateFormatter()
        if reply.expires_at.contains(".") { parser.formatOptions.insert(.withFractionalSeconds) }
        let encoded = reply.credential_envelope
        guard let expiry = parser.date(from: reply.expires_at), expiry > Date(),
              encoded.range(of: #"^[A-Za-z0-9_-]{1,2048}\z"#, options: .regularExpression) != nil else {
            throw ScenarioError.invalidReply
        }
        let standard = encoded.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        let padded = standard + String(repeating: "=", count: (4 - standard.utf8.count % 4) % 4)
        guard let bytes = Data(base64Encoded: padded), bytes.base64EncodedString() == padded,
              (230...768).contains(bytes.count) else { throw ScenarioError.invalidReply }
        // Production selector required by the material type. Signed firmware chooses its endpoint.
        return ProvisioningMaterial(apiEndpoint: Data([1]), mtu: UInt64(mtu), credentialEnvelope: bytes)
    }

    func confirm(_ attempt: UUID) async throws -> (owner: Owner, response: Data) {
        let data = try await request("/api/pairings/\(attempt.uuidString.lowercased())/confirm", Data("{}".utf8))
        let reply = try JSONDecoder().decode(Reply.self, from: data)
        guard reply.state == "paired" else { throw ScenarioError.notConfirmed }
        return try (reply.owner(), data)
    }

    func unbind(_ owner: Owner, serial: String, nonce: String,
                check: @Sendable () async throws -> Void,
                removeCredential: @Sendable (String) async throws -> DeprovisionResult) async throws {
        let grant = try await removalGrant(owner, serial: serial, nonce: nonce, check: check)
        guard try await removeCredential(grant).success else { throw ScenarioError.refused }
        try await completeUnbind(owner, serial: serial, check: check)
    }

    func removalGrant(_ owner: Owner, serial: String, nonce: String,
                      check: @Sendable () async throws -> Void) async throws -> String {
        struct Grant: Decodable { let grant_blob: String }
        guard nonce.range(of: #"^[a-f0-9]{32}\z"#, options: .regularExpression) != nil,
              nonce.contains(where: { $0 != "0" }) else { throw ScenarioError.invalidReply }
        try await check()
        guard try await lookup(serial: serial) == owner else { throw ScenarioError.stale }
        try await check()
        let path = "/api/devices/" + owner.deviceID + "/grant"
        let data = try await request(path, JSONEncoder().encode(["nonce_d": nonce]))
        let grant = try JSONDecoder().decode(Grant.self, from: data)
        guard !grant.grant_blob.isEmpty else { throw ScenarioError.invalidReply }
        try await check()
        guard try await lookup(serial: serial) == owner else { throw ScenarioError.stale }
        try await check()
        return grant.grant_blob
    }

    func completeUnbind(_ owner: Owner, serial: String, check: @Sendable () async throws -> Void) async throws {
        try await check()
        guard try await lookup(serial: serial) == owner else { throw ScenarioError.stale }
        try await check()
        let result = try await request("/api/devices/" + owner.deviceID + "/unpair", Data("{}".utf8))
        try await check()
        guard try JSONDecoder().decode(Reply.self, from: result).state == "unpaired" else { throw ScenarioError.notConfirmed }
    }
}

/// Call one operation at a time on the foreground connection. Scope the journal and isCurrent
/// to account, project, verified serial and selection. Invalidate permanently on any change.
struct DeviceExamples: Sendable {
    enum Intent: Sendable {
        case pair, prepared(UUID), installed(UUID), unbind(BindingBackend.Owner)
        case record(BindingBackend.Owner, RecordingAction)
        case reset(BindingBackend.Owner, String)
        case settings(BindingBackend.Owner, DeviceConnectionSettings)
        case firmware(BindingBackend.Owner, String, String), assigned(FirmwareAssignment)
        case upload(BindingBackend.Owner, String, UInt32, UUID)
    }

    let client: BotaDeviceClient
    let device: ConnectedDevice
    let backend: BindingBackend
    let isCurrent: @Sendable () -> Bool
    let save: @Sendable (Intent) async throws -> Void
    private let sessionID: String

    init(client: BotaDeviceClient, device: ConnectedDevice, expectedSerial: String, backend: BindingBackend,
         isCurrent: @escaping @Sendable () -> Bool, save: @escaping @Sendable (Intent) async throws -> Void) async throws {
        guard isCurrent(), !expectedSerial.isEmpty, device.serialNumber == expectedSerial,
              let session = try await client.clientPresence.nextReport(deviceID: device.id), isCurrent()
        else { throw ScenarioError.stale }
        self.client = client
        self.device = device
        self.backend = backend
        self.isCurrent = isCurrent
        self.save = save
        sessionID = session.sessionID
    }

    @discardableResult
    func check() async throws -> SDKClientContext {
        try Task.checkCancellation()
        guard isCurrent(), let session = try await client.clientPresence.nextReport(deviceID: device.id),
              session.sessionID == sessionID, isCurrent() else { throw ScenarioError.stale }
        return session
    }

    func verify(_ owner: BindingBackend.Owner) async throws {
        try await check()
        guard try await backend.lookup(serial: device.serialNumber) == owner else { throw ScenarioError.stale }
        try await check()
        guard try await client.controls.isProvisioned(device) else { throw ScenarioError.notConfirmed }
        try await check()
    }

    /// First bind only. Keep the exact attempt ID if installation or confirmation becomes uncertain.
    func bind() async throws -> (owner: BindingBackend.Owner, response: Data) {
        try await check()
        guard try await backend.lookup(serial: device.serialNumber) == nil else { throw ScenarioError.notAuthorized }
        try await check()
        guard try await client.controls.readPairingState(from: device) == .unpaired else { throw ScenarioError.notConfirmed }
        try await save(.pair)
        try await check()
        let attempt = Attempt()
        try await client.provisioning.provision(device, materialID: UUID().uuidString) { input in
            try await check()
            let material = try await backend.prepare(input, for: device, check: { try await check() }) { id in
                try await save(.prepared(id))
                try await attempt.capture(id)
            }
            try await check()
            return material
        }
        guard let id = await attempt.id else { throw ScenarioError.notConfirmed }
        try await save(.installed(id))
        return try await finishBinding(installed: id)
    }

    /// On a lost confirm response supply only the installed attempt saved for this scope.
    func finishBinding(installed id: UUID) async throws -> (owner: BindingBackend.Owner, response: Data) {
        try await check()
        guard try await client.controls.isProvisioned(device) else { throw ScenarioError.notConfirmed }
        try await check()
        let confirmation = try await backend.confirm(id)
        try await verify(confirmation.owner)
        return confirmation
    }

    func unbind(_ owner: BindingBackend.Owner) async throws {
        try await verify(owner)
        try await requireIdle()
        try await save(.unbind(owner))
        try await check()
        #if BOTA_LOCAL_WIFI
        let result = try await client.provisioning.deprovision(device) { nonce in
            try await backend.removalGrant(owner, serial: device.serialNumber, nonce: nonce, check: { try await check() })
        }
        guard result.success else { throw ScenarioError.refused }
        try await backend.completeUnbind(owner, serial: device.serialNumber, check: { try await check() })
        #else
        guard let nonce = try await client.controls.readAuthNonce(from: device) else { throw ScenarioError.notAuthorized }
        try await backend.unbind(owner, serial: device.serialNumber, nonce: nonce, check: { try await check() }) { grant in
            try await requireIdle()
            return try await client.provisioning.deprovision(device, grantBlob: grant)
        }
        #endif
    }

    private actor Attempt {
        private(set) var id: UUID?
        func capture(_ value: UUID) throws {
            guard id == nil else { throw ScenarioError.stale }
            id = value
        }
    }
}
