package dev.bota.examples.connect

import dev.bota.sdk.model.*
import java.time.Instant
import java.util.Base64
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Test

class BindingScenariosTest {
    private val device = ConnectedDevice(
        "test", "Example-1", DeviceType.BotaPin, "1.2.3", isProvisioned = false,
        connectionState = ConnectionState.Connected, mtu = 185,
    )
    private val request = ProvisioningMaterialRequest(device.serialNumber, ByteArray(16) { 1 }, ByteArray(64) { 2 })
    private val attempt = "00000000-0000-4000-8000-000000000001"
    private val binding = Binding(device.serialNumber, "dev_example", 7)
    private val bytes = ByteArray(230).also { "BOTATOK1".encodeToByteArray().copyInto(it) }
    private val prepared = mapOf(
        "pairing_id" to attempt,
        "credential_envelope" to Base64.getUrlEncoder().withoutPadding().encodeToString(bytes),
        "expires_at" to Instant.now().plusSeconds(120).toString(),
    )

    @Test fun prepareSavesExactAttemptAndReturnsOnlyEncryptedMaterial() = runBlocking {
        val events = mutableListOf<String>()
        val api = Pairings { path, body ->
            events += path
            assertEquals(mapOf("model" to "bota_pin", "serial_number" to "Example-1", "pk_d" to "02".repeat(64),
                "has_credential" to false, "firmware_version" to "1.2.3"), body)
            prepared
        }
        val material = api.prepare(device, request, {}, { events += it })
        assertEquals(listOf("/api/pairings", attempt), events)
        assertArrayEquals(bytes, material.credentialEnvelope)
        assertEquals(185uL, material.mtu)
        assertTrue(material.deviceToken.isEmpty())
    }

    @Test fun pin4GUsesThePinRegistrationModelAndUnknownModelsNeverReachTheBackend() = runBlocking {
        val models = mutableListOf<Any?>()
        val api = Pairings { path, body ->
            assertEquals("/api/pairings", path)
            models.add(body?.get("model"))
            prepared
        }
        for (model in listOf(DeviceType.BotaPin4G, DeviceType.BotaNote)) {
            api.prepare(device.copy(deviceType = model), request, {}, {})
        }
        val unknown = runCatching { api.prepare(device.copy(deviceType = DeviceType.Unknown(255u)), request, {}, {}) }
        assertTrue(unknown.isFailure)
        assertEquals(listOf("bota_pin", "bota_note"), models)
    }

    @Test fun staleOrExpiredAnswerCannotBeWrittenToTheDevice() {
        for (change in listOf("stale", "expired", "invalid encoding", "attempt injection")) {
            var valid = true
            val api = Pairings { _, _ ->
                when (change) {
                    "stale" -> prepared.also { valid = false }
                    "expired" -> prepared + ("expires_at" to Instant.EPOCH.toString())
                    "attempt injection" -> prepared + ("pairing_id" to "../other")
                    else -> prepared + ("credential_envelope" to "not base64")
                }
            }
            assertThrows(Exception::class.java) {
                runBlocking { api.prepare(device, request, { check(valid) }, {}) }
            }
        }
    }

    @Test fun unknownConfirmationIsNeverAbortedOrReplaced() = runBlocking {
        val routes = mutableListOf<String>()
        val api = Pairings { path, _ ->
            routes += path
            if (routes.size == 1) error("answer lost")
            mapOf("state" to "paired", "device_id" to binding.id, "binding_generation" to 7)
        }
        assertThrows(IllegalStateException::class.java) { runBlocking { api.confirm(attempt) } }
        assertEquals(binding, api.confirm(attempt).binding(device.serialNumber))
        assertEquals(List(2) { "/api/pairings/$attempt/confirm" }, routes)
    }

    @Test fun unpairRequiresOwnershipAndPositiveDeviceResult() {
        for (mode in listOf("stale", "device failure", "stale after grant", "success")) {
            val calls = mutableListOf<String>()
            var active = true
            val api = Pairings { path, body ->
                calls += path.substringAfterLast('/')
                when {
                    body == null -> mapOf("state" to "yours", "device_id" to binding.id,
                        "binding_generation" to if (mode == "stale") 8 else 7)
                    path.endsWith("/grant") -> {
                        assertEquals(mapOf("nonce_d" to "ab".repeat(16)), body)
                        if (mode == "stale after grant") active = false
                        mapOf("grant_blob" to "AQID")
                    }
                    else -> mapOf("state" to "unpaired")
                }
            }
            val result = runCatching {
                runBlocking {
                    api.unpair(binding, { check(active) }, { "ab".repeat(16) }, { calls += "persist" }) {
                        calls += "device"
                        mode == "success"
                    }
                }
            }
            assertEquals(mode == "success", result.isSuccess)
            assertEquals(mode == "success", "unpair" in calls)
            assertEquals(mode == "success", "persist" in calls)
            if (mode == "success") assertTrue(calls.indexOf("persist") < calls.indexOf("unpair"))
            assertEquals(mode == "device failure" || mode == "success", "device" in calls)
            assertEquals(mode != "stale", "grant" in calls)
        }
    }
}
