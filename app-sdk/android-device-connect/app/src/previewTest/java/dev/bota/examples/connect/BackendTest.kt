package dev.bota.examples.connect

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class BackendTest {
    @Test
    fun appSessionIsOnlySentToTheConfiguredHttpsOrigin() {
        val token = "a".repeat(32)
        val api = Backend("https://customer.example", token)
        val lookup = api.lookupRequest("demo?other=1")
        assertEquals("customer.example", lookup.url.host)
        assertEquals("demo?other=1", lookup.url.queryParameter("serial_number"))
        assertEquals("Bearer $token", lookup.header("Authorization"))
        for (path in listOf("https://other.example", "//other.example", "/api/devices/dev_a/../other",
            "/api/devices/dev_a/wifi-config/grant?extra=1")) {
            assertTrue(runCatching { api.postRequest(path, "{}") }.isFailure)
        }
        assertEquals("POST", api.postRequest("/api/devices/dev_a/country-sync", "{}").method)
    }

    @Test
    fun rejectsServerKeysAndUnsafeOriginsBeforeSendingAnything() {
        for (prefix in listOf("sk_", "rk_", "dtok_", "up_")) {
            assertTrue(runCatching { Backend("https://customer.example", prefix + "x".repeat(36)) }.isFailure)
        }
        for (origin in listOf("http://customer.example", "https://name@customer.example", "https://customer.example/api",
            "https://customer.example?query=1", "https://customer.example/#fragment")) {
            assertTrue(runCatching { Backend(origin, "a".repeat(32)) }.isFailure)
        }
    }
}
