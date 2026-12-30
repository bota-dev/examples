package dev.bota.examples.connect

import dev.bota.sdk.EncryptedUploadV2Recording
import dev.bota.sdk.model.RecordingControlResult
import dev.bota.sdk.model.RecordingState
import java.time.Instant
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Test

class RecordingScenariosTest {
    @Test fun stopRequiresTheSameRecordingBeforeAndAfterGrant() = runBlocking {
        for (change in listOf("wrong", "replaced", "expired", "lost", "normal")) {
            var grants = 0
            var writes = 0
            val answer = runCatching {
                controlRecording(
                    RecordingAction.Stop("selected"),
                    state = {
                        val replaced = change == "wrong" || (change == "replaced" && grants == 1)
                        RecordingState(writes == 0, if (replaced) "other" else "selected")
                    },
                    authorize = {
                        grants++
                        RecordingGrant("AQID", if (change == "expired") Instant.EPOCH else Instant.now().plusSeconds(30))
                    },
                    send = {
                        writes++
                        if (change == "lost") error("timeout")
                        RecordingControlResult(success = true)
                    },
                )
            }
            assertEquals(change == "normal", answer.isSuccess)
            assertEquals(if (change == "wrong") 0 else 1, grants)
            assertEquals(if (change == "lost" || change == "normal") 1 else 0, writes)
        }
    }

    @Test fun startingDuringAnExistingRecordingNeverRequestsAGrant() {
        assertThrows(IllegalStateException::class.java) {
            runBlocking {
                controlRecording(RecordingAction.Start, { RecordingState(true, "other") },
                    { fail("unexpected grant"); error("grant") }, { fail("unexpected write"); error("write") })
            }
        }
    }

    @Test fun positiveStartRequiresReadback() = runBlocking {
        var sent = false
        val result = controlRecording(RecordingAction.Start, { RecordingState(sent, if (sent) "new" else null) },
            { RecordingGrant("AQID", Instant.now().plusSeconds(10)) }, {
                sent = true
                RecordingControlResult(success = true)
            })
        assertEquals("new", result.recordingId)
    }

    @Test fun v2SelectionRejectsAmbiguousStaleOrChangedEvidence() {
        fun entry(generation: UInt = 1u, length: ULong = 512u, digest: Byte = 1) =
            EncryptedUploadV2Recording("00000000-0000-4000-8000-000000000001", generation, length, ByteArray(32) { digest })
        val valid = entry()
        assertSame(valid, selectedV2(entry(), listOf(valid)))
        for (catalog in listOf(emptyList(), listOf(entry(), entry()), listOf(entry(generation = 2u)),
            listOf(entry(length = 513u)), listOf(entry(digest = 2)))) {
            assertThrows(IllegalStateException::class.java) { selectedV2(entry(), catalog) }
        }
    }
}
