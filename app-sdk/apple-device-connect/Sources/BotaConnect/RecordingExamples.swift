import BotaAppSDK
import Foundation

extension DeviceExamples {
    enum RecordingAction: Sendable, Equatable {
        case start
        case stop(recordingID: String)
        #if BOTA_LOCAL_WIFI
        case pause(recordingID: String), resume(recordingID: String)

        func validateActivity(_ activity: RecordingActivity) throws {
            switch self {
            case .start: guard activity.state == "idle" else { throw ScenarioError.busy }
            case .stop(let id):
                guard activity.state != "idle", activity.recordingUUID == id else { throw ScenarioError.stale }
            case .pause(let id), .resume(let id):
                guard activity.pauseSupported, activity.mediaDurationMs != nil, id == activity.recordingUUID,
                      activity.state == (self == .pause(recordingID: id) ? "recording" : "paused") else {
                    throw ScenarioError.stale
                }
            }
        }
        #endif

        func validate(_ state: RecordingState) throws {
            switch self {
            case .start: guard !state.active else { throw ScenarioError.busy }
            #if BOTA_LOCAL_WIFI
            case .pause, .resume: throw ScenarioError.unsupported
            #endif
            case .stop(let id):
                guard state.active, !id.isEmpty, id == state.recordingID else { throw ScenarioError.stale }
            }
        }
    }

    /// The backend authorizes exactly this action, device, owner and fresh nonce.
    func record(_ owner: BindingBackend.Owner, action: RecordingAction,
                grant: @escaping @Sendable (BindingBackend.Owner, RecordingAction, String) async throws -> String) async throws {
        try await verify(owner)
        if action == .start { try await requireIdle() }
        #if BOTA_LOCAL_WIFI
        guard let activity = try await client.controls.readRecordingActivity(from: device) else {
            throw ScenarioError.notConfirmed
        }
        try action.validateActivity(activity)
        try await check()
        try await save(.record(owner, action))
        let issue: DeviceGrantProvider = { nonce in
            try await check()
            let response = try await grant(owner, action, nonce)
            try await check()
            return response
        }
        let result: RecordingControlResult
        switch action {
        case .start: result = try await client.controls.requestStartRecordingWhenIdle(device, grant: issue)
        case .stop(let id): result = try await client.controls.requestStopRecording(device, recordingUUID: id, grant: issue)
        case .pause(let id): result = try await client.controls.requestPauseRecording(device, recordingUUID: id, grant: issue)
        case .resume(let id): result = try await client.controls.requestResumeRecording(device, recordingUUID: id, grant: issue)
        }
        #else
        try action.validate(await client.controls.readRecordingState(from: device))
        try await check()
        try await save(.record(owner, action))
        try await check()
        guard let nonce = try await client.controls.readAuthNonce(from: device),
              nonce.count == 32, nonce.contains(where: { $0 != "0" }) else { throw ScenarioError.notAuthorized }
        try await check()
        let blob = try await grant(owner, action, nonce)
        try await check()
        try action.validate(await client.controls.readRecordingState(from: device))
        try await check()
        let result: RecordingControlResult
        switch action {
        case .start: result = try await client.controls.requestStartRecording(device, grantBlob: blob)
        case .stop: result = try await client.controls.requestStopRecording(device, grantBlob: blob)
        }
        #endif
        try await check()
        guard result.success else { throw ScenarioError.refused }
    }

    /// Combined inventory is metadata only. Keep the SDK's legacy and encrypted V2 selections distinct.
    func catalog(_ owner: BindingBackend.Owner) async throws -> [PendingRecording] {
        try await verify(owner)
        try await requireIdle()
        let rows = try await client.recordings.listPendingRecordings(device)
        try await check()
        return rows
    }

    static func verifySelection(_ chosen: EncryptedUploadV2Recording, in catalog: [EncryptedUploadV2Recording]) throws {
        let matching = catalog.filter { $0.uuid == chosen.uuid }
        guard matching.count == 1, matching.first == chosen else { throw ScenarioError.stale }
    }

    /// The provider owns your authenticated authorization, staging, manifest, finalization and
    /// signed completion-receipt callbacks. Bind every callback to the original account and upload.
    func syncBLE(_ owner: BindingBackend.Owner, recording: EncryptedUploadV2Recording,
                 operationID: UUID, provider: @escaping EncryptedUploadV2ProfileProvider) async throws {
        try await verify(owner)
        try await requireIdle()
        let fresh = try await client.recordings.listEncryptedUploadV2Recordings(device)
        try await check()
        try Self.verifySelection(recording, in: fresh)
        try await save(.upload(owner, recording.uuid, recording.generation, operationID))
        try await requireIdle()
        try await client.recordings.syncEncryptedRecordingV2(device, recording: recording, operationID: operationID) { context in
            guard context.recording == recording else { throw ScenarioError.stale }
            try await check()
            // Use context.readAuthNonce() and context.checkpoint inside this provider.
            let material = try await provider(context)
            do {
                try await check()
                guard material.uploadContext != nil else { throw ScenarioError.notAuthorized }
                return material
            } catch {
                await material.cancelPreparation()
                throw error
            }
        }
        try await check()
        // V2 delivers its verified receipt and CONFIRM itself. Never send a separate delete.
    }
}

#if BOTA_LOCAL_WIFI
extension DeviceExamples {
    /// iOS only. Use a new, explicit operation after the user approves the temporary hotspot.
    func syncLocalWiFi(_ owner: BindingBackend.Owner, recording: EncryptedUploadV2Recording,
                       operationID: UUID, controlGrant: @escaping LocalWiFiControlGrantProvider,
                       provider: @escaping EncryptedUploadV2ProfileProvider) async throws {
        guard let generation = Int64(exactly: owner.generation) else {
            throw ScenarioError.unsupported
        }
        try await verify(owner)
        try await requireIdle()
        let fresh = try await client.recordings.listEncryptedUploadV2Recordings(device)
        try await check()
        try Self.verifySelection(recording, in: fresh)
        try await save(.upload(owner, recording.uuid, recording.generation, operationID))
        try await check()
        try await client.recordings.syncLocalWiFiRecordingV2(
            device, recording: recording, operationID: operationID, bindingGeneration: generation,
            controlGrant: { request in
                try await check()
                let response = try await controlGrant(request)
                try await check()
                return response
            }
        ) { context in
            guard context.recording == recording, context.localWiFiCapabilities != nil,
                  !recording.markersRequired || context.localWiFiMarkerCapability != nil else { throw ScenarioError.stale }
            try await check()
            // Request only local_wifi. For marked captures request markers_required, return the
            // kind 5 bundle, supply submitMarkers and fetch both kind 6 receipts for this owner.
            let material = try await provider(context)
            do {
                try await check()
                guard material.uploadContext != nil else { throw ScenarioError.notAuthorized }
                return material
            } catch {
                await material.cancelPreparation()
                throw error
            }
        }
        try await check()
    }
    /// Persist the original operation ID and catalog row on the account before starting.
    /// The accountProject argument is a stable account/project identifier, never an access token.
    static func offlineScope(accountProject: String, serial: String, owner: BindingBackend.Owner,
                             recording: EncryptedUploadV2Recording, operationID: UUID) throws -> String {
        guard !recording.markersRequired else { throw ScenarioError.unsupported }
        guard !accountProject.isEmpty, !serial.isEmpty, owner.generation > 0 else { throw ScenarioError.stale }
        let scope = [accountProject, serial, owner.deviceID, String(owner.generation),
                     recording.uuid, String(recording.generation), operationID.uuidString]
        return String(decoding: try JSONEncoder().encode(scope), as: UTF8.self)
    }

    /// Only use on explicitly qualified firmware with a server-confirmed offline delivery session.
    func captureOffline(_ owner: BindingBackend.Owner, recording: EncryptedUploadV2Recording, operationID: UUID,
                        handover: LocalWiFiHandover, provider: @escaping EncryptedUploadV2ProfileProvider) async throws -> String {
        guard !recording.markersRequired, let generation = Int64(exactly: owner.generation) else {
            throw ScenarioError.unsupported
        }
        try await verify(owner)
        try await requireIdle()
        let catalog = try await client.recordings.listEncryptedUploadV2Recordings(device)
        try Self.verifySelection(recording, in: catalog)
        try await check()
        try await save(.upload(owner, recording.uuid, recording.generation, operationID))
        try await check()
        // Only the account/owner scope survives an authenticated takeover. The SDK disconnects BLE.
        return try await client.recordings.syncLocalWiFiHandoverV2(
            device, recording: recording, operationID: operationID, bindingGeneration: generation,
            handover: handover, provider: provider)
    }

    /// Run without reconnecting. Set wake to true on network recovery or an explicit user retry.
    static func publishOffline(client: BotaDeviceClient, handover: LocalWiFiHandover, wake: Bool) async throws -> String {
        try await client.recordings.resumeLocalWiFiDelivery(handover: handover, wake: wake)
    }

    /// Rebuild DeviceExamples after reconnect. The provider must recover the original published
    /// session and signed receipt. It must not start another upload or create a replacement owner.
    func confirmPublished(_ owner: BindingBackend.Owner, recording: EncryptedUploadV2Recording, operationID: UUID,
                          handover: LocalWiFiHandover, provider: @escaping EncryptedUploadV2ProfileProvider) async throws {
        guard let generation = Int64(exactly: owner.generation) else { throw ScenarioError.stale }
        try await verify(owner)
        let result = try await client.recordings.confirmLocalWiFiDelivery(
            device, recording: recording, operationID: operationID, bindingGeneration: generation,
            handover: handover, provider: provider)
        guard result == "confirmed" else { throw ScenarioError.notConfirmed }
    }
}
#endif
