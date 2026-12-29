package dev.bota.examples.connect

import dev.bota.sdk.EncryptedUploadV2Material
import dev.bota.sdk.EncryptedUploadV2ProviderContext
import dev.bota.sdk.EncryptedUploadV2Recording
import dev.bota.sdk.EncryptedUploadV2SecurityPolicy
import dev.bota.sdk.PendingRecording
import dev.bota.sdk.model.DeviceState
import dev.bota.sdk.model.RecordingControlResult
import dev.bota.sdk.model.RecordingState
import dev.bota.sdk.model.WireValue
import java.time.Instant
import java.util.UUID
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.withContext

internal sealed interface RecordingAction {
    data object Start : RecordingAction
    class Stop(val recordingId: String) : RecordingAction {
        init { require(recordingId.isNotBlank()) }
    }
}

internal class RecordingGrant(val blob: String, val expiresAt: Instant)

/** The app backend authorizes this specific action before requesting a recording grant. */
internal suspend fun BoundDevice.record(
    action: RecordingAction,
    grant: suspend (owner: Binding, action: RecordingAction, nonceD: String) -> RecordingGrant,
): RecordingState {
    requirePaired()
    if (action == RecordingAction.Start) requireIdle()
    return controlRecording(
        action,
        state = { link.checked { client.controls.readRecordingState(device) } },
        authorize = { link.checked { grant(owner, action, nonce()) } },
        send = { blob ->
            link.checked {
                when (action) {
                    RecordingAction.Start -> client.controls.requestStartRecording(device, blob)
                    is RecordingAction.Stop -> client.controls.requestStopRecording(device, blob)
                }
            }
        },
    )
}

internal suspend fun controlRecording(
    action: RecordingAction,
    state: suspend () -> RecordingState,
    authorize: suspend () -> RecordingGrant,
    send: suspend (String) -> RecordingControlResult,
): RecordingState {
    suspend fun verifyTarget() {
        val current = state()
        when (action) {
            RecordingAction.Start -> check(!current.active)
            is RecordingAction.Stop -> check(current.active && current.recordingId == action.recordingId)
        }
    }
    verifyTarget()
    val grant = authorize()
    verifyTarget()
    check(grant.blob.isNotBlank() && grant.expiresAt.isAfter(Instant.now()))
    val result = send(grant.blob)
    check(result.success) { "Recording command declined. Read device state." }
    return state().also { check(it.active == (action == RecordingAction.Start)) }
}

internal suspend fun BoundDevice.requireIdle() {
    val current = status()
    check(current.state == WireValue.Known(DeviceState.Idle) && !current.flags.syncActive)
}

/** Metadata only. Keep legacy entries distinct from v2 recordings. */
internal suspend fun BoundDevice.catalog(): List<PendingRecording> {
    requireIdle()
    return link.checked { client.recordings.listPendingRecordings(device) }
}

/** Use only with explicit permission to upload and let the SDK confirm this exact source.
 * The host fences the operation to a durable, exclusive source reservation across all transports.
 */
internal suspend fun BoundDevice.syncEncrypted(
    selection: PendingRecording.EncryptedV2,
    operationId: UUID,
    requireReservation: suspend (Binding, UUID, EncryptedUploadV2Recording) -> Unit,
    prepare: suspend (Binding, UUID, EncryptedUploadV2ProviderContext) -> EncryptedUploadV2Material,
) {
    requireIdle()
    val current = selectedV2(selection.recording, link.checked {
        client.recordings.listEncryptedUploadV2Recordings(device)
    })
    link.checked { requireReservation(owner, operationId, current) }
    requireIdle()
    link.checked {
        client.recordings.syncEncryptedRecordingV2(device, current, operationId) { context ->
            link.checkCurrent()
            selectedV2(current, listOf(context.recording))
            // Inside select, get the nonce via context.readAuthNonce(), never a nested control call.
            val material = prepare(owner, operationId, context)
            try {
                link.checkCurrent()
                check(material.policy == EncryptedUploadV2SecurityPolicy.V2Required)
                check(material.recordingId == current.uuid && material.uploadContext != null)
                material
            } catch (failure: Throwable) {
                withContext(NonCancellable) { material.cancelPreparation() }
                throw failure
            }
        }
    }
}

internal fun selectedV2(
    selected: EncryptedUploadV2Recording,
    catalog: List<EncryptedUploadV2Recording>,
): EncryptedUploadV2Recording {
    val current = checkNotNull(catalog.singleOrNull { it.uuid == selected.uuid })
    check(current.generation == selected.generation && current.storageFormat == selected.storageFormat)
    check(current.ciphertextLength == selected.ciphertextLength && current.ciphertextLength > 0uL)
    check(current.ciphertextSha256.size == 32 && current.ciphertextSha256.contentEquals(selected.ciphertextSha256))
    check(current.startedAtMs == selected.startedAtMs && current.durationMs == selected.durationMs)
    check(current.plaintextLength == selected.plaintextLength)
    check(current.markersRequired == selected.markersRequired)
    return current
}
