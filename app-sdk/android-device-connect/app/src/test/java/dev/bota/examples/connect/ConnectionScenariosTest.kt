package dev.bota.examples.connect

import dev.bota.sdk.*
import dev.bota.sdk.model.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Test

class ConnectionScenariosTest {
    @Test fun actionsRejectOverlapAndBlockReplacementAfterFailedCleanup() = runBlocking {
        val actions = DeviceActions()
        actions.run {
            assertTrue(runCatching { actions.run { "nested" } }.isFailure)
        }
        assertEquals("released", actions.run { "released" })
        assertTrue(runCatching { actions.shutdown { error("not drained") } }.isFailure)
        assertTrue(runCatching { actions.run { "new owner" } }.isFailure)
    }

    private fun failure(code: BotaErrorCode) = BotaSDKError.Core(code, BotaOperation.Reconnect, true, null, "")

    @Test fun retriesOnlyTransientConnectErrorsWithBoundedBackoff() = runBlocking {
        val waits = mutableListOf<Long>()
        var attempts = 0
        assertEquals("connected", retryConnection({ true }, { waits += it }) {
            if (++attempts < 3) throw failure(BotaErrorCode.DeviceNotFound)
            "connected"
        })
        assertEquals(listOf(1_000L, 2_000L), waits)
        for (cause in listOf(failure(BotaErrorCode.IdentityMismatch), CancellationException())) {
            attempts = 0
            val result = runCatching { retryConnection({ true }, {}) { attempts++; throw cause } }
            assertSame(cause, result.exceptionOrNull())
            assertEquals(1, attempts)
        }
        attempts = 0
        runCatching { retryConnection({ true }, {}) { attempts++; throw failure(BotaErrorCode.Timeout) } }
        assertEquals(3, attempts)
    }

    @Test fun changingAccountDuringBackoffBlocksTheNextAttempt() = runBlocking {
        var allowed = true
        var attempts = 0
        runCatching {
            retryConnection({ allowed }, { allowed = false }) { attempts++; throw failure(BotaErrorCode.Timeout) }
        }
        assertEquals(1, attempts)
    }

    @Test fun monitorsClearOnEndOrFailureAndRejectStaleValues() = runBlocking {
        for (end in listOf("stale", "normal", "error")) {
            var current = true
            val shown = mutableListOf<Int?>()
            val result = runCatching {
                observeCurrent(flow<Int> {
                    emit(1)
                    if (end == "stale") { current = false; emit(2) }
                    if (end == "error") error("link lost")
                }, { check(current) }, { shown += it })
            }
            assertEquals(listOf(1, null), shown)
            assertEquals(end == "normal", result.isSuccess)
        }
    }

    @Test fun diagnosticAckRequiresUniqueIdsFromThisRead() {
        val ids = listOf("event-1", "event-2")
        assertEquals(listOf("event-2"), validatedAck(ids, listOf("event-2")))
        assertTrue(validatedAck(ids, emptyList()).isEmpty())
        for (invalid in listOf(listOf("event-3"), listOf("event-1", "event-1"))) {
            assertThrows(IllegalArgumentException::class.java) { validatedAck(ids, invalid) }
        }
    }

    @Test fun normalizingForNotePreservesWifiAndDropsCellular() {
        val settings = DeviceConnectionSettings(
            DeviceConnectionSettings.EnabledConnections(true, true),
            uploadNetworkPreference = listOf(DeviceConnectionSettings.ConnectionType.Wifi,
                DeviceConnectionSettings.ConnectionType.Cellular),
        )
        val updated = settings.withIdleTimeout(DeviceType.BotaNote, 120)
        assertFalse(updated.enabledConnections.cellular)
        assertFalse(updated.heartbeatEnabledConnections.cellular)
        assertTrue(updated.enabledConnections.wifi)
        assertEquals(120, updated.powerManagement.wifiIdleTimeoutSeconds)
        assertEquals(180, settings.powerManagement.wifiIdleTimeoutSeconds)
        assertEquals(listOf(DeviceConnectionSettings.ConnectionType.Wifi), updated.uploadNetworkPreference)
        for (seconds in listOf(9, 99, 2550)) {
            assertThrows(IllegalArgumentException::class.java) { settings.withIdleTimeout(DeviceType.BotaPin, seconds) }
        }
    }

    @Test fun heartbeatUsesOnlyCurrentPresenceAndGeneration() {
        val context = SDKClientContext(1, "session", 2, "android", "sample", "1")
        val result = context.forBinding(Binding("Example-1", "dev_example", 8))
        assertEquals(8L, result["binding_generation"])
        assertEquals(2L, result["sequence"])
        assertEquals(setOf("schema_version", "session_id", "sequence", "platform", "sdk_package",
            "sdk_version", "binding_generation"), result.keys)
    }
}
