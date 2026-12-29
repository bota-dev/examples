package dev.bota.examples.connect

import dev.bota.sdk.BotaDeviceClient
import dev.bota.sdk.model.ConnectedDevice
import dev.bota.sdk.model.DeviceType
import dev.bota.sdk.model.PairingState
import dev.bota.sdk.model.ProvisioningMaterial
import dev.bota.sdk.model.ProvisioningMaterialRequest
import java.time.Instant
import java.util.Base64
import java.util.UUID
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.first

internal typealias Fields = Map<String, Any?>

internal data class Binding(val serial: String, val id: String, val generation: Long) {
    init {
        require(serial.matches(Regex("[A-Za-z0-9-]{4,64}")))
        require(id.matches(Regex("dev_[A-Za-z0-9]+")) && generation in 1..9_007_199_254_740_991L)
    }
}

internal fun Fields.binding(serial: String): Binding {
    check(get("state") in setOf("paired", "yours"))
    val generation = get("binding_generation")
    require(generation is Int || generation is Long)
    return Binding(serial, get("device_id") as String, (generation as Number).toLong())
}

/** Capture the verified SDK object and current account/selection once. Invalidate on any change. */
internal class Link(
    val client: BotaDeviceClient,
    val device: ConnectedDevice,
    private val isCurrent: () -> Boolean,
) {
    suspend fun checkCurrent() {
        currentCoroutineContext().ensureActive()
        check(isCurrent() && client.devices.connectionUpdates().first() === device && isCurrent())
    }

    suspend fun <T> checked(action: suspend () -> T): T {
        checkCurrent()
        val result = action()
        checkCurrent()
        return result
    }
}

/** The host's isCurrent also checks the captured server binding and operation selection. */
internal class BoundDevice(val link: Link, val owner: Binding) {
    val client = link.client
    val device = link.device

    init { require(device.serialNumber == owner.serial) }

    suspend fun requirePaired() {
        check(link.checked { client.controls.isProvisioned(device) })
    }

    suspend fun nonce(): String = link.checked {
        checkNotNull(client.controls.readAuthNonce(device)).also(::requireNonce)
    }
}

internal fun requireNonce(nonce: String) {
    require(nonce.matches(Regex("[a-f0-9]{32}")) && nonce.any { it != '0' })
}

/** Inject authenticated HTTPS to the device-binding example. Null body means GET, otherwise POST.
 * Reject non-success HTTP responses and disable automatic retries and redirects. */
internal class Pairings(private val request: suspend (path: String, body: Fields?) -> Fields) {
    suspend fun lookup(serial: String): Fields {
        require(serial.matches(Regex("[A-Za-z0-9-]{4,64}")))
        return request("/api/devices?serial_number=$serial", null)
    }

    /** Only for a first pairing. Save the attempt durably before supplying the SDK with material. */
    suspend fun bind(
        link: Link,
        saveAttempt: suspend (String) -> Unit,
        saveProvisioned: suspend (String) -> Unit,
    ): Fields {
        val client = link.client
        val device = link.device
        check(link.checked { lookup(device.serialNumber) }["state"] == "available")
        check(link.checked { client.controls.readPairingState(device) } == PairingState.Unpaired)
        var attempt: String? = null
        link.checked {
            client.provisioning.provision(device) { input ->
                check(attempt == null)
                prepare(device, input, link::checkCurrent) { id ->
                    saveAttempt(id)
                    attempt = id
                }
            }
        }
        check(link.checked { client.controls.isProvisioned(device) })
        val provisioned = checkNotNull(attempt)
        link.checked { saveProvisioned(provisioned) }
        return link.checked { confirm(provisioned) }.also { answer ->
            val owner = answer.binding(device.serialNumber)
            check(link.checked { lookup(device.serialNumber) }.binding(device.serialNumber) == owner)
        }
    }

    internal suspend fun prepare(
        device: ConnectedDevice,
        input: ProvisioningMaterialRequest,
        checkCurrent: suspend () -> Unit,
        saveAttempt: suspend (String) -> Unit,
    ): ProvisioningMaterial {
        require(input.serialNumber == device.serialNumber && input.devicePublicKey.size == 64)
        require(device.mtu in 23..517 && device.firmwareVersion.matches(Regex("[!-~]{1,32}")))
        val model = when (device.deviceType) {
            DeviceType.BotaPin, DeviceType.BotaPin4G -> "bota_pin"
            DeviceType.BotaNote -> "bota_note"
            else -> error("This model has no exact mapping in the example backend")
        }
        checkCurrent()
        val answer = request("/api/pairings", mapOf(
            "serial_number" to input.serialNumber, "model" to model, "has_credential" to false,
            "pk_d" to input.devicePublicKey.joinToString("") { "%02x".format(it) },
            "firmware_version" to device.firmwareVersion,
        ))
        checkCurrent()
        val id = attemptId(answer["pairing_id"] as String)
        val encoded = answer["credential_envelope"] as String
        require(encoded.matches(Regex("[A-Za-z0-9_-]{1,1024}")))
        val envelope = Base64.getUrlDecoder().decode(encoded)
        require(Base64.getUrlEncoder().withoutPadding().encodeToString(envelope) == encoded)
        saveAttempt(id)
        checkCurrent()
        check(Instant.parse(answer["expires_at"] as String).isAfter(Instant.now()))
        // beta.28 requires a one-byte placeholder. Signed firmware selects its own environment.
        return ProvisioningMaterial(byteArrayOf(1), byteArrayOf(), device.mtu.toULong(), envelope)
    }

    /** Retry only after the device accepted that same saved attempt. Never abort a lost confirm. */
    suspend fun confirm(id: String): Fields =
        request("/api/pairings/" + attemptId(id) + "/confirm", emptyMap())
            .also { check(it["state"] == "paired") }

    /** Use only when cancelling a known unfinished attempt. A completed attempt can return paired. */
    suspend fun abort(id: String): String =
        (request("/api/pairings/" + attemptId(id) + "/abort", emptyMap())["state"] as String)
            .also { check(it == "cancelled" || it == "paired") }

    private fun attemptId(id: String) = id.also { require(UUID.fromString(id).toString() == id) }

    suspend fun unbind(session: BoundDevice, confirmed: Binding, saveCleared: suspend (Binding) -> Unit) {
        require(session.owner == confirmed)
        session.requirePaired()
        unpair(confirmed, session.link::checkCurrent, session::nonce, saveCleared) { grant ->
            session.client.provisioning.deprovision(session.device, grant).success
        }
    }

    internal suspend fun unpair(
        owner: Binding,
        checkCurrent: suspend () -> Unit,
        nonce: suspend () -> String,
        saveCleared: suspend (Binding) -> Unit,
        deprovision: suspend (String) -> Boolean,
    ) = removeWithOneGrant(owner, checkCurrent, saveCleared) { grant ->
        deprovision(grant(nonce()))
    }

    internal suspend fun removeWithOneGrant(
        owner: Binding,
        checkCurrent: suspend () -> Unit,
        saveCleared: suspend (Binding) -> Unit,
        remove: suspend (obtain: suspend (String) -> String) -> Boolean,
    ) {
        suspend fun verifyOwner() {
            checkCurrent()
            check(lookup(owner.serial).binding(owner.serial) == owner)
            checkCurrent()
        }
        verifyOwner()
        val base = "/api/devices/" + owner.id
        val available = java.util.concurrent.atomic.AtomicBoolean(true)
        var issued = false
        try {
            val removed = remove { fresh ->
                check(available.compareAndSet(true, false))
                requireNonce(fresh)
                checkCurrent()
                val grant = request("$base/grant", mapOf("nonce_d" to fresh))["grant_blob"] as String
                verifyOwner()
                check(grant.isNotBlank())
                issued = true
                grant
            }
            check(issued && removed)
        } finally { available.set(false) }
        checkCurrent()
        saveCleared(owner)
        verifyOwner()
        check(request("$base/unpair", emptyMap())["state"] == "unpaired")
        checkCurrent()
    }
}
