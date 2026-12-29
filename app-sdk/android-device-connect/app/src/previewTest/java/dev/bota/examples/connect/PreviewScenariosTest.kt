package dev.bota.examples.connect

import dev.bota.sdk.FirmwareImage
import java.time.Instant
import kotlinx.coroutines.runBlocking
import okhttp3.Request
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PreviewScenariosTest {
    @Test
    fun offlineAuthorityIsLimitedToAnUnmarkedSourceAndOneUploadSession() = runBlocking {
        val id = java.util.UUID.randomUUID()
        var active = true
        var sent = 0
        fun capture(marked: Boolean) = OfflineCapture(
            Binding("TEST-1234", "dev_example", 2), "acct1", id,
            dev.bota.sdk.EncryptedUploadV2Recording("01".repeat(16), 3u, 1000uL, ByteArray(32), markersRequired = marked),
            { active }, { id }, { _, _, _ -> error("No grant expected") },
            { _, _, _, _, _, _, _ -> sent++; "{}" }, {},
        )
        assertTrue(runCatching { capture(true) }.isFailure)
        val hook = capture(false).handover.request
        val path = "/" + id + "/delivery"
        hook("GET", path, null, null, emptyMap())
        assertTrue(runCatching { hook("GET", "/another/delivery", null, null, emptyMap()) }.isFailure)
        assertTrue(runCatching { hook("GET", path + "/../admin", null, null, emptyMap()) }.isFailure)
        assertTrue(runCatching { hook("GET", path, null, byteArrayOf(1), emptyMap()) }.isFailure)
        active = false
        assertTrue(runCatching { hook("GET", path, null, null, emptyMap()) }.isFailure)
        assertTrue(sent == 1)
    }

    @Test
    fun unpairCallbackIsRequiredSingleUseAndExpiresWithTheRequest() = runBlocking {
        val owner = Binding("TEST-1234", "dev_example", 2)
        var grants = 0
        var cleared = false
        val pairings = Pairings { path, body ->
            when {
                body == null -> mapOf("state" to "yours", "device_id" to owner.id, "binding_generation" to 2)
                path.endsWith("/grant") -> {
                    grants++
                    mapOf("grant_blob" to "opaque")
                }
                else -> {
                    assertTrue(cleared)
                    mapOf("state" to "unpaired")
                }
            }
        }
        lateinit var stale: suspend (String) -> String
        assertTrue(runCatching {
            pairings.removeWithOneGrant(owner, {}, { cleared = true }) { stale = it; true }
        }.isFailure)
        assertTrue(runCatching { stale("ab".repeat(16)) }.isFailure)
        assertFalse(cleared)
        pairings.removeWithOneGrant(owner, {}, { cleared = true }) { obtain ->
            assertTrue(obtain("ab".repeat(16)) == "opaque")
            assertTrue(runCatching { obtain("ab".repeat(16)) }.isFailure)
            true
        }
        assertTrue(cleared && grants == 1)
    }

    @Test
    fun onlyAnExactPersonalSnapshotOffersForget() {
        assertTrue(canOfferForget("personal", true, true, "Cafe", 4))
        assertFalse(canOfferForget("managed", true, true, "Cafe", 4))
        assertFalse(canOfferForget("personal", false, true, "Cafe", 4))
        assertFalse(canOfferForget("personal", true, false, "Cafe", 4))
        assertFalse(canOfferForget("personal", true, true, "Café", 4))
    }

    @Test
    fun releaseRequiresAnExactOriginAndDigestBeforeAnyNetworkCall() {
        fun allowed(url: String, sha: String = "1".repeat(64)) = runCatching {
            val image = FirmwareImage("1.3.2", 4096u, 12u, 42uL, Request.Builder().url(url).build())
            ApprovedRelease("release1", image, sha, "updates.example")
        }.isSuccess
        assertTrue(allowed("https://updates.example/image"))
        assertFalse(allowed("http://updates.example/image"))
        assertFalse(allowed("https://updates.example.attacker.example/image"))
        assertFalse(allowed("https://updates.example:4433/image"))
        assertFalse(allowed("https://updates.example/image", "0"))
    }

    @Test
    fun captureTargetAndGrantCannotBeMissingOrExpired() {
        val id = "01".repeat(16)
        CaptureChange("pause", id)
        assertTrue(runCatching { CaptureChange("resume", null) }.isFailure)
        assertTrue(runCatching { CaptureChange("start", id) }.isFailure)
        assertTrue(runCatching { CaptureChange("stop", "wrong") }.isFailure)
        assertTrue(runCatching { CaptureChange("replace", id) }.isFailure)
        assertTrue(runCatching { RecordingGrant("old", Instant.EPOCH).fresh() }.isFailure)
    }
}
