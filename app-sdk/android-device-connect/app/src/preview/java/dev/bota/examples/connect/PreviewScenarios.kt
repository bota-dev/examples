package dev.bota.examples.connect

import dev.bota.sdk.EncryptedUploadV2Material
import dev.bota.sdk.EncryptedUploadV2ProviderContext
import dev.bota.sdk.EncryptedUploadV2Recording
import dev.bota.sdk.EncryptedUploadV2SecurityPolicy
import dev.bota.sdk.FirmwareImage
import dev.bota.sdk.PendingRecording
import dev.bota.sdk.model.FirmwareUpdatePhase
import dev.bota.sdk.model.FirmwareUpdateProgress
import dev.bota.sdk.model.RecordingActivity
import java.time.Instant
import java.util.UUID
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.withContext

/** The target is the compact recording UUID read before the user chose the action. */
internal class CaptureChange(val action: String, val target: String?) {
    init {
        require(action in setOf("start", "pause", "resume", "stop"))
        if (action == "start") require(target == null)
        else require(target != null && target.matches(Regex("[a-f0-9]{32}")))
    }
}

internal fun RecordingGrant.fresh(): String {
    check(blob.isNotBlank() && expiresAt.isAfter(Instant.now()))
    return blob
}

internal suspend fun BoundDevice.activity(): RecordingActivity? {
    requirePaired()
    return link.checked { client.controls.readRecordingActivity(device) }
}

/** Each callback authorizes exactly one action and returns its new recording grant. */
internal suspend fun BoundDevice.changeCapture(
    change: CaptureChange,
    authorize: suspend (owner: Binding, change: CaptureChange, nonceD: String) -> RecordingGrant,
): RecordingActivity {
    requirePaired()
    val grant: suspend (String) -> String = { nonce ->
        requireNonce(nonce)
        link.checked { authorize(owner, change, nonce) }.fresh()
    }
    val result = link.checked {
        with(client.controls) {
            when (change.action) {
                "start" -> requestStartRecordingWhenIdle(device, grant)
                "pause" -> requestPauseRecording(device, checkNotNull(change.target), grant)
                "resume" -> requestResumeRecording(device, checkNotNull(change.target), grant)
                "stop" -> requestStopRecording(device, checkNotNull(change.target), grant)
                else -> error("Invalid recording action")
            }
        }
    }
    check(result.success)
    return checkNotNull(activity())
}

/** Construct from trusted metadata for the exact device. Keep signed URLs out of logs. */
internal class ApprovedRelease(
    val id: String,
    val image: FirmwareImage,
    val sha256: String,
    approvedHost: String,
) {
    init {
        val url = image.request.url
        require(id.isNotBlank() && image.version.isNotBlank() && image.sizeBytes > 0u && image.downloadId > 0uL)
        require(sha256.matches(Regex("[0-9a-fA-F]{64}")))
        require(image.request.method == "GET" && url.isHttps && url.host == approvedHost && url.port == 443)
        require(url.username.isEmpty() && url.password.isEmpty() && url.fragment == null)
    }
}

/** The backend checks power and release eligibility before approving this exact release.
 * Keep automatic reconnect suspended until the SDK finishes its own reboot and version check. */
internal suspend fun BoundDevice.installOverBluetooth(
    release: ApprovedRelease,
    authorize: suspend (Binding, ApprovedRelease) -> String,
    progress: (FirmwareUpdateProgress) -> Unit,
) {
    requireIdle()
    var completed = false
    client.ota.updateFirmware(device, release.image, release.sha256) {
        link.checked { authorize(owner, release) }
    }.collect {
        completed = it.phase == FirmwareUpdatePhase.Complete
        progress(it)
    }
    check(completed)
}

/** Same durable reservation and receipt as BLE sync. Select local_wifi on the backend.
 * Request Android network permission in the foreground before calling. */
internal suspend fun BoundDevice.syncLocalWiFi(
    selection: PendingRecording.EncryptedV2,
    operationId: UUID,
    requireReservation: suspend (Binding, UUID, EncryptedUploadV2Recording) -> Unit,
    postControlGrant: suspend (Binding, String) -> String,
    prepare: suspend (Binding, UUID, EncryptedUploadV2ProviderContext) -> EncryptedUploadV2Material,
) {
    // Marked sources require the kind-5 bundle and submitMarkers on the same material.
    requireIdle()
    val current = selectedV2(selection.recording, link.checked {
        client.recordings.listEncryptedUploadV2Recordings(device)
    })
    link.checked { requireReservation(owner, operationId, current) }
    requireIdle()
    link.checked {
        client.recordings.syncLocalWiFiRecordingV2(device, current, operationId, owner.generation, { body ->
            link.checked { postControlGrant(owner, body) }
        }) { context ->
            link.checkCurrent()
            selectedV2(current, listOf(context.recording))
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

/** Use the SDK's request-scoped nonce and protected BLE owner for removal. */
internal suspend fun Pairings.unbindProtected(
    session: BoundDevice,
    confirmed: Binding,
    saveCleared: suspend (Binding) -> Unit,
) {
    require(session.owner == confirmed)
    session.requirePaired()
    removeWithOneGrant(confirmed, session.link::checkCurrent, saveCleared) { obtain ->
        session.client.provisioning.deprovision(session.device, obtain).success
    }
}
