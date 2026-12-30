package dev.bota.examples.connect

import dev.bota.sdk.BotaDeviceClient
import dev.bota.sdk.BotaErrorCode
import dev.bota.sdk.BotaSDKError
import dev.bota.sdk.SDKClientContext
import dev.bota.sdk.model.DeviceConnectionSettings
import dev.bota.sdk.model.DeviceDiagnosticsBatch
import dev.bota.sdk.model.DeviceStatus
import dev.bota.sdk.model.DeviceType
import dev.bota.sdk.model.WiFiStatusInfo
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.withContext

/** Run once on unexpected loss in a foreground job. Serialize with manual scan and disconnect. */
internal suspend fun BotaDeviceClient.autoReconnect(
    expected: Binding,
    stillWanted: () -> Boolean,
    api: Pairings,
): BoundDevice {
    val device = retryConnection(stillWanted) {
        check(devices.connectionUpdates().first() == null && stillWanted())
        devices.reconnect(expected.serial)
    }
    try {
        val session = BoundDevice(Link(this, device, stillWanted), expected)
        session.requirePaired()
        check(session.link.checked { api.lookup(expected.serial) }.binding(expected.serial) == expected)
        return session
    } catch (error: Throwable) {
        withContext(NonCancellable) {
            if (devices.connectionUpdates().first() === device) devices.disconnect()
        }
        throw error
    }
}

internal suspend fun <T> retryConnection(
    stillWanted: () -> Boolean,
    wait: suspend (Long) -> Unit = { delay(it) },
    connect: suspend () -> T,
): T {
    for (attempt in 0..2) {
        currentCoroutineContext().ensureActive()
        check(stillWanted())
        try {
            return connect()
        } catch (failure: BotaSDKError.Core) {
            if (attempt == 2 || !failure.retryable || failure.code !in setOf(
                BotaErrorCode.DeviceNotFound, BotaErrorCode.Timeout, BotaErrorCode.ConnectionFailed,
            )) throw failure
            wait(1_000L shl attempt)
        }
    }
    error("No connection")
}

internal suspend fun BoundDevice.status(): DeviceStatus {
    requirePaired()
    return link.checked { client.devices.readStatus() }
}

/** Pass a per-connection display and cancel its collector when that connection ends. */
internal suspend fun BoundDevice.monitorStatus(display: (DeviceStatus?) -> Unit) {
    requirePaired()
    observeCurrent(client.devices.statusUpdates(), link::checkCurrent, display)
}

internal suspend fun BoundDevice.monitorWiFi(display: (WiFiStatusInfo?) -> Unit) {
    requirePaired()
    observeCurrent(client.wifi.statusUpdates(device), link::checkCurrent, display)
}

internal suspend fun <T : Any> observeCurrent(
    events: Flow<T>,
    checkCurrent: suspend () -> Unit,
    display: (T?) -> Unit,
) {
    try {
        events.collect { value ->
            checkCurrent()
            display(value)
        }
    } finally {
        display(null)
    }
}

/** Preserve unrelated fields and verify what the device stored. */
internal suspend fun BoundDevice.setWiFiIdleTimeout(seconds: Int): DeviceConnectionSettings {
    requireIdle()
    val settings = link.checked { client.provisioning.readConnectionSettings(device) }
    val desired = settings.withIdleTimeout(device.deviceType, seconds)
    link.checked { client.provisioning.writeConnectionSettings(desired, device) }
    val actual = link.checked { client.provisioning.readConnectionSettings(device) }
    check(actual.normalized(device.deviceType) == desired)
    return actual
}

internal fun DeviceConnectionSettings.withIdleTimeout(model: DeviceType, seconds: Int): DeviceConnectionSettings {
    require(seconds in 10..2540 && seconds % 10 == 0 && model !is DeviceType.Unknown)
    return copy(powerManagement = powerManagement.copy(wifiIdleTimeoutSeconds = seconds)).normalized(model)
}

/** The host owns heartbeat cadence, command handling and binding authorization. */
internal suspend fun BoundDevice.heartbeat(
    relay: suspend (Binding, Fields) -> Fields,
): Fields {
    val fresh = status()
    val report = link.checked { checkNotNull(client.clientPresence.nextReport(device.id)) }
    val body = mapOf(
        "connection_type" to listOf("ble"),
        "firmware_version" to device.firmwareVersion,
        "battery_percent" to fresh.batteryLevel,
        "storage_used_mb" to fresh.storageUsedMb,
        "storage_total_mb" to fresh.storageTotalMb,
        "pending_recordings" to fresh.pendingRecordings,
        "client_context" to report.forBinding(owner),
    )
    return link.checked { relay(owner, body) }.also {
        check(it["client_context_result"] != "scope_mismatch" && it["country_sync_result"] != "stale_binding")
    }
}

internal fun SDKClientContext.forBinding(owner: Binding): Fields = mapOf(
    "schema_version" to schemaVersion, "session_id" to sessionId, "sequence" to sequence,
    "platform" to platform, "sdk_package" to sdkPackage, "sdk_version" to sdkVersion,
    "binding_generation" to owner.generation,
)

/** Never forward raw messages into analytics or Android logs. */
internal suspend fun BoundDevice.countLogs(consent: Boolean, display: (Int?) -> Unit) {
    require(consent)
    requirePaired()
    var count = 0
    observeCurrent(client.logs.streamLogs(device), link::checkCurrent) { line ->
        display(if (line == null) null else ++count)
    }
}

/** The host submits only approved data and returns IDs durably accepted for this exact device. */
internal suspend fun BoundDevice.sendDiagnostics(
    consent: Boolean,
    submit: suspend (Binding, DeviceDiagnosticsBatch) -> List<String>,
) {
    require(consent)
    requirePaired()
    val batch = link.checked { client.logs.readDiagnosticEvents(device) }
    val sent = batch.events.map { it.eventId }
    if (sent.isEmpty()) return
    val accepted = validatedAck(sent, link.checked { submit(owner, batch) })
    if (accepted.isNotEmpty()) {
        requirePaired()
        link.checked { client.logs.acknowledgeDiagnosticEvents(device, accepted) }
    }
}

internal fun validatedAck(sent: List<String>, accepted: List<String>): List<String> {
    require(sent.distinct().size == sent.size && accepted.distinct().size == accepted.size)
    require(accepted.all { it.isNotBlank() && it in sent })
    return accepted.toList()
}

/** Share one instance for all owners of the SDK singleton. Do not queue stale user actions. */
internal class DeviceActions {
    private val lock = Mutex()
    private var cleanupFailed = false

    suspend fun <T> run(action: suspend () -> T): T {
        check(lock.tryLock()) { "Wait for the current action to finish" }
        try {
            check(!cleanupFailed)
            currentCoroutineContext().ensureActive()
            return action()
        } finally {
            lock.unlock()
        }
    }

    /** Invalidate the account, cancel and join its jobs and close setup sessions before calling. */
    suspend fun shutdown(destroy: suspend () -> Unit) = withContext(NonCancellable) {
        this@DeviceActions.run {
            cleanupFailed = true
            destroy()
            cleanupFailed = false
        }
    }
}
