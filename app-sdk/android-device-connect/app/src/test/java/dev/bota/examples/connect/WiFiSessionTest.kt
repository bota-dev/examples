package dev.bota.examples.connect

import dev.bota.sdk.model.ConnectionState
import dev.bota.sdk.model.ConnectedDevice
import dev.bota.sdk.model.DeviceType
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Test

class WiFiSessionTest {
    private val device = ConnectedDevice(
        "test", "Example-1", DeviceType.BotaPin, "1.2", isProvisioned = false,
        connectionState = ConnectionState.Connected, mtu = 185,
    )

    @Test fun requireVerifiedSelectionAndDiscardOldAnswersEvenForTheSameSerial() {
        val session = WiFiSession()
        assertNull(session.selection(device.serialNumber))
        session.update(device)
        assertNull(session.selection("Example-2"))
        val capture = checkNotNull(session.selection(device.serialNumber))
        assertTrue(session.isCurrent(capture))
        session.update(null)
        assertFalse(session.isCurrent(capture))
        session.update(device)
        assertFalse(session.isCurrent(capture))
        assertTrue(session.isCurrent(checkNotNull(session.selection(device.serialNumber))))
    }

    @Test fun scanNeedsConfirmationAndAFreshPairingOnThisConnection() = runBlocking {
        val session = WiFiSession()
        session.update(device)
        val capture = checkNotNull(session.selection(device.serialNumber))
        var reads = 0
        var scans = 0
        suspend fun attempt(confirmed: Boolean, paired: Boolean, replace: Boolean = false) =
            session.scan(capture, confirmed, {
                reads++
                if (replace) session.update(device)
                paired
            }, { scans++; 3 })
        assertNull(attempt(false, true))
        assertEquals(0, reads)
        assertNull(attempt(true, false))
        assertEquals(0, scans)
        assertEquals(3, attempt(true, true))
        assertNull(attempt(true, true, replace = true))
        assertEquals(1, scans)
        assertEquals(3, reads)
    }
}
