package dev.bota.examples.connect

import android.content.Context
import dev.bota.sdk.BotaConfiguration
import dev.bota.sdk.model.FactoryResetCompletion
import dev.bota.sdk.model.FactoryResetGrantRequest
import dev.bota.sdk.model.FactoryResetPersistenceResult
import dev.bota.sdk.model.PairingState
import java.time.Instant
import java.util.Base64
import okhttp3.OkHttpClient

/** Use at initial SDK configuration in an app that transfers data. */
internal fun transferConfiguration(context: Context) = BotaConfiguration(
    context,
    networkClient = OkHttpClient.Builder()
        .followRedirects(false).followSslRedirects(false).retryOnConnectionFailure(false).build(),
)

/** Construct from the server's exact reset command after the user approved all local data loss. */
internal class ResetCommand(val owner: Binding, val id: String) {
    init {
        require(id.matches(Regex("cmd_[A-Za-z0-9]+")) && owner.generation <= UInt.MAX_VALUE.toLong())
    }

    fun grantBody(input: FactoryResetGrantRequest): Fields {
        require(input.serialNumber == owner.serial && input.commandId == id)
        require(input.bindingGeneration == owner.generation.toULong())
        val nonce = input.nonce.joinToString("") { "%02x".format(it) }.also(::requireNonce)
        return mapOf("nonce_d" to nonce, "command_id" to id, "binding_generation" to owner.generation)
    }

    fun verify(result: FactoryResetPersistenceResult) {
        require(result.commandId == id && result.bindingGeneration == owner.generation.toULong())
    }
}

/** Persist the device result before local finalization. The backend ACK is a separate later step. */
internal suspend fun BoundDevice.erase(
    command: ResetCommand,
    eraseAllConfirmed: Boolean,
    persist: suspend (ResetCommand, FactoryResetPersistenceResult) -> Unit,
    grant: suspend (Binding, Fields) -> Fields,
): FactoryResetCompletion {
    require(eraseAllConfirmed && command.owner == owner)
    requireIdle()
    val completion = client.factoryReset.factoryReset(
        device, command.id, owner.generation.toULong(),
        persistResult = { result ->
            command.verify(result)
            link.checked { persist(command, result) }
        },
    ) { input ->
        val response = link.checked { grant(owner, command.grantBody(input)) }
        check(Instant.parse(response["expires_at"] as String).isAfter(Instant.now()))
        Base64.getDecoder().decode(response["grant_blob"] as String).also { require(it.size == 179) }
    }
    check(completion.commandId == command.id && completion.bindingGeneration == owner.generation.toULong())
    return completion
}

/** Reconcile the same journaled reset only. A missing result never authorizes another erase. */
internal suspend fun BoundDevice.resumeReset(
    pending: ResetCommand,
    saved: FactoryResetPersistenceResult,
    persist: suspend (ResetCommand, FactoryResetPersistenceResult) -> Unit,
): FactoryResetCompletion? {
    require(pending.owner == owner)
    pending.verify(saved)
    // Receipt recovery only. The original reset may already have cleared the pairing.
    val pairing = link.checked { client.controls.readPairingState(device) }
    check(pairing == PairingState.Paired || pairing == PairingState.Unpaired)
    val result = client.factoryReset.resumePendingFactoryReset(device, owner.generation.toULong()) {
        pending.verify(it)
        check(it.localRecordingsDeleted == saved.localRecordingsDeleted)
        link.checked { persist(pending, it) }
    } ?: return null
    check(result.commandId == pending.id && result.bindingGeneration == owner.generation.toULong())
    return result
}

/** The backend assigns a device-filtered release. The device downloads it over Wi-Fi or cellular. */
internal suspend fun BoundDevice.assignUpdate(
    releaseId: String,
    version: String,
    saveIntent: suspend (Binding, String, String) -> Unit,
    assign: suspend (Binding, Fields) -> Fields,
    saveAssignment: suspend (UpdateAssignment) -> Unit,
): UpdateAssignment {
    require(releaseId.matches(Regex("fw_[A-Za-z0-9]+")) && version.isNotBlank())
    require(version != device.firmwareVersion)
    requireIdle()
    check(!link.checked { client.devices.readStatus() }.flags.lowBattery)
    link.checked { saveIntent(owner, releaseId, version) }
    val answer = link.checked { assign(owner, mapOf("firmware_release_id" to releaseId)) }
    val update = UpdateAssignment(owner, releaseId, version, answer["id"] as String)
    check(update.status(answer) == "pending")
    link.checked { saveAssignment(update) }
    // Suspend app auto-reconnect before assigning, so the device can send its own heartbeat.
    client.devices.disconnect()
    return update
}

internal class UpdateAssignment(val owner: Binding, val releaseId: String, val version: String, val id: String) {
    init { require(id.matches(Regex("ota_[A-Za-z0-9]+"))) }

    suspend fun readOnce(current: () -> Boolean, latest: suspend (Binding) -> Fields?): String {
        check(current())
        val response = latest(owner)
        check(current())
        return status(response)
    }

    /** The authenticated GET callback unwraps data. Null or a replacement stops polling. */
    fun status(latest: Fields?): String {
        check(latest != null && latest["id"] == id && latest["device_id"] == owner.id)
        check(latest["firmware_release_id"] == releaseId)
        return (latest["status"] as String).also {
            check(it in setOf("pending", "delivered", "applied", "failed", "cancelled"))
        }
    }

    suspend fun verifyInstallation(reconnected: BoundDevice, latest: suspend (Binding) -> Fields?) {
        check(reconnected.owner == owner)
        reconnected.requirePaired()
        check(status(reconnected.link.checked { latest(owner) }) == "applied")
        check(reconnected.device.firmwareVersion == version)
    }
}
