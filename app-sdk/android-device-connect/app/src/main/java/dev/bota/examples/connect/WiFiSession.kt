package dev.bota.examples.connect

import dev.bota.sdk.model.ConnectedDevice

/** Each SDK connection event invalidates earlier results, even after reconnecting to the same serial. */
internal class WiFiSession {
    class Selection(val device: ConnectedDevice)
    private var active: Selection? = null

    fun update(device: ConnectedDevice?) { active = device?.let(::Selection) }
    fun selection(serial: String) = active?.takeIf { serial.isNotBlank() && it.device.serialNumber == serial.trim() }
    fun isCurrent(captured: Selection) = active === captured

    suspend fun scan(
        captured: Selection,
        countryConfirmed: Boolean,
        isProvisioned: suspend (ConnectedDevice) -> Boolean,
        networkCount: suspend (ConnectedDevice) -> Int,
    ): Int? {
        if (!countryConfirmed || !isCurrent(captured) || !isProvisioned(captured.device)) return null
        if (!isCurrent(captured)) return null
        return networkCount(captured.device).takeIf { isCurrent(captured) }
    }
}
