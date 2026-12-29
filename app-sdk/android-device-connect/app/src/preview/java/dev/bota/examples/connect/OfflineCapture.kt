package dev.bota.examples.connect

import dev.bota.sdk.BotaDeviceClient
import dev.bota.sdk.EncryptedUploadV2ProfileProvider
import dev.bota.sdk.EncryptedUploadV2Recording
import dev.bota.sdk.LocalWiFiHandover
import java.util.UUID
import org.json.JSONObject

/** Restore these inputs from one exclusive reservation, including after process death.
 * accountScope identifies both the project and the signed-in account. isCurrent checks
 * that exact account, binding and reservation independently of the Bluetooth connection. */
internal class OfflineCapture(
    private val owner: Binding,
    accountScope: String,
    private val operationId: UUID,
    private val source: EncryptedUploadV2Recording,
    private val isCurrent: () -> Boolean,
    uploadSessionId: () -> UUID,
    grant: suspend (owner: Binding, endpoint: String, json: String) -> String,
    request: suspend (owner: Binding, session: UUID, method: String, endpoint: String,
                      json: String?, ciphertext: ByteArray?, headers: Map<String, String>) -> String,
    onState: (String) -> Unit,
) {
    init {
        require(!source.markersRequired)
        require(accountScope.isNotBlank() && '\u0000' !in accountScope)
        selectedV2(source, listOf(source))
    }

    val handover = LocalWiFiHandover(
        scope = listOf(accountScope, owner.id, owner.serial, owner.generation,
            source.uuid, source.generation, operationId).joinToString("\u0000"),
        isCurrent = isCurrent,
        grant = { json ->
            check(isCurrent())
            val endpoint = if (JSONObject(json).has("handover_version")) "handover-grant" else "control-grant"
            grant(owner, endpoint, json).also { check(isCurrent()) }
        },
        request = { method, path, json, part, headers ->
            check(isCurrent())
            // Read the session saved by the material provider. Never trust a URL from a callback.
            val session = uploadSessionId()
            val prefix = "/" + session + "/"
            require(path.startsWith(prefix))
            val endpoint = path.removePrefix(prefix)
            when (method + " " + endpoint) {
                "GET delivery", "GET preaccept-manifest" -> require(json == null && part == null)
                "POST preaccept-manifest", "POST resume-cloud", "POST delivery/submit" ->
                    require(!json.isNullOrBlank() && part == null)
                "POST delivery/parts" -> {
                    require(json == null && part != null && part.isNotEmpty())
                    require(headers.keys == setOf("Content-Type", "X-Bota-Owner-Revision",
                        "X-Bota-Writer-Epoch", "X-Bota-Upload-Offset"))
                    require(headers["Content-Type"] == "application/octet-stream")
                }
                else -> error("Unexpected delivery request")
            }
            if (part == null) require(headers.isEmpty())
            // Authenticate at the fixed backend origin, disable redirects, consume part inline.
            request(owner, session, method, endpoint, json, part, headers).also { check(isCurrent()) }
        },
        onState = onState,
    )

    /** Reserve first and disable auto-reconnect. prepare persists the accepted material and
     * session for this operation, using the provider context's readAuthNonce for first issuance. */
    suspend fun capture(device: BoundDevice, prepare: EncryptedUploadV2ProfileProvider): String {
        check(device.owner == owner && isCurrent())
        device.requirePaired()
        device.requireIdle()
        val current = selectedV2(source, device.link.checked {
            device.client.recordings.listEncryptedUploadV2Recordings(device.device)
        })
        device.requireIdle()
        check(isCurrent())
        // The SDK releases BLE after authenticated commitment. Do not check the old link on return.
        return device.client.recordings.syncLocalWiFiHandoverV2(
            device.device, current, operationId, owner.generation, handover, prepare,
        )
    }

    /** Run with Internet access and the same reservation. No Bluetooth link is required. */
    suspend fun resume(client: BotaDeviceClient, explicitResume: Boolean): String =
        client.recordings.resumeLocalWiFiDelivery(handover, wake = explicitResume)

    /** After pending_confirmation, reconnect and verify the same binding. Supply the original
     * authorization, a fresh upload-context exchange and a signed completion receipt. */
    suspend fun confirm(reconnected: BoundDevice, restore: EncryptedUploadV2ProfileProvider): String {
        check(reconnected.owner == owner && isCurrent())
        reconnected.requirePaired()
        reconnected.requireIdle()
        return reconnected.link.checked {
            reconnected.client.recordings.confirmLocalWiFiDelivery(
                reconnected.device, source, operationId, owner.generation, handover, restore,
            )
        }
    }
}
