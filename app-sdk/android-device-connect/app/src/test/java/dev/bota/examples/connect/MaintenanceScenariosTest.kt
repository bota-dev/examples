package dev.bota.examples.connect

import dev.bota.sdk.model.FactoryResetGrantRequest
import dev.bota.sdk.model.FactoryResetPersistenceResult
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Test

class MaintenanceScenariosTest {
    private val owner = Binding("Example-1", "dev_example", 2)
    private val command = ResetCommand(owner, "cmd_example")

    @Test fun resetGrantBodyBindsSerialGenerationCommandAndFreshNonce() {
        fun request(serial: String = owner.serial, generation: ULong = 2uL, id: String = command.id,
                    nonce: ByteArray = ByteArray(16) { 1 }) = FactoryResetGrantRequest(serial, nonce, id, generation)
        assertEquals(mapOf("nonce_d" to "01".repeat(16), "command_id" to command.id, "binding_generation" to 2L),
            command.grantBody(request()))
        for (wrong in listOf(request("Example-2"), request(generation = 3uL), request(id = "cmd_other"),
            request(nonce = ByteArray(16)))) {
            assertThrows(IllegalArgumentException::class.java) { command.grantBody(wrong) }
        }
    }

    @Test fun resetPersistenceRejectsAnotherCommandOrBinding() {
        command.verify(FactoryResetPersistenceResult(command.id, 2u, 3u))
        assertThrows(IllegalArgumentException::class.java) {
            command.verify(FactoryResetPersistenceResult("cmd_other", 2u, 3u))
        }
        assertThrows(IllegalArgumentException::class.java) {
            command.verify(FactoryResetPersistenceResult(command.id, 1u, 3u))
        }
    }

    @Test fun firmwareWatcherStopsOnMissingOrReplacedAssignmentEvenIfReportedApplied() {
        val update = UpdateAssignment(owner, "fw_example", "1.2.3", "ota_example")
        val applied = mapOf("id" to update.id, "device_id" to owner.id,
            "firmware_release_id" to update.releaseId, "status" to "applied")
        assertEquals("applied", update.status(applied))
        assertEquals("delivered", update.status(applied + ("status" to "delivered")))
        var active = true
        assertThrows(IllegalStateException::class.java) {
            runBlocking { update.readOnce({ active }) { active = false; applied } }
        }
        for (other in listOf(null, applied + ("id" to "ota_other"), applied + ("device_id" to "dev_other"),
            applied + ("firmware_release_id" to "fw_other"), applied + ("status" to "unexpected"))) {
            assertThrows(IllegalStateException::class.java) { update.status(other) }
        }
    }
}
