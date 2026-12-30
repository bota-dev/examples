package dev.bota.examples.connect

import android.widget.LinearLayout
import dev.bota.sdk.BotaDeviceClient
import dev.bota.sdk.model.ConnectedDevice

/** Published beta.28 uses the status and scan controls in MainActivity. */
internal fun installWiFiSetup(
    content: LinearLayout,
    client: BotaDeviceClient,
    inspect: (suspend (ConnectedDevice) -> String) -> Unit,
): (() -> Unit)? = null
