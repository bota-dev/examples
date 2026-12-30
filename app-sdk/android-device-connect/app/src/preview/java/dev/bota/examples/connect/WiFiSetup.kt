package dev.bota.examples.connect

import android.text.InputType
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import dev.bota.sdk.BotaDeviceClient
import dev.bota.sdk.WiFiSetupSession
import dev.bota.sdk.model.ConnectedDevice
import dev.bota.sdk.model.WiFiConfigResult
import java.util.concurrent.atomic.AtomicBoolean

/** Debug preview for an existing binding. Select it with -PbotaLocalMaven. */
internal fun installWiFiSetup(
    content: LinearLayout,
    client: BotaDeviceClient,
    inspect: (suspend (ConnectedDevice) -> String) -> Unit,
): (() -> Unit)? {
    val context = content.context
    fun field(label: String, secret: Boolean = false) = EditText(context).apply {
        hint = label
        setSingleLine()
        isSaveEnabled = false
        importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO
        if (secret) inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
        content.addView(this)
    }
    fun button(label: String, click: () -> Unit) {
        content.addView(Button(context).apply { text = label; setOnClickListener { click() } })
    }

    content.addView(TextView(context).apply { text = "Local SDK preview · Use your paired device and trusted HTTPS backend." })
    val origin = field("App backend origin, e.g. https://app.example")
    val token = field("App access token, never a Bota API key", secret = true)
    val ssid = field("Network name")
    val password = field("Password, empty for an open network", secret = true)
    val networks = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
    var current = AtomicBoolean(false)
    var backend: Backend? = null
    var session: WiFiSetupSession? = null

    fun reset() {
        current.set(false)
        session?.close()
        session = null
        backend?.cancel()
        backend = null
        token.text.clear()
        password.text.clear()
        ssid.text.clear()
        networks.removeAllViews()
        origin.isEnabled = true
        token.isEnabled = true
    }

    button("Open Wi-Fi setup") {
        inspect { device ->
            if (session == null) {
                val api = try { Backend(origin.text.toString().trim(), token.text.toString()) }
                finally { token.text.clear() }
                val active = AtomicBoolean(true)
                current = active
                backend = api
                origin.isEnabled = false
                token.isEnabled = false
                try {
                    val owner = api.lookup(device.serialNumber)
                    check(active.get())
                    session = client.wifi.setupSession(
                        device, owner.getString("device_id"), owner.getLong("binding_generation"),
                        post = api::post, isCurrent = active::get,
                    )
                } catch (error: Exception) {
                    if (active.get()) reset()
                    throw error
                }
            }
            val applied = checkNotNull(session).onReconnect()
            "Device applied " + applied.countryAlpha2 + " (revision " + applied.countryRevision + ")."
        }
    }
    button("Clear app session", ::reset)

    fun action(label: String, block: suspend (WiFiSetupSession) -> String) {
        button(label) {
            inspect {
                val setup = session ?: return@inspect "Check the pairing first."
                block(setup)
            }
        }
    }
    action("Scan Wi-Fi on device") { setup ->
        networks.removeAllViews()
        val results = setup.scan().networks
        results.forEach { network ->
            networks.addView(Button(context).apply {
                text = network.ssid
                setOnClickListener {
                    ssid.setText(network.ssid)
                    password.text.clear()
                }
            })
        }
        "Found " + results.size + " networks. Tap a name or enter it manually."
    }
    content.addView(networks)
    action("Join network") { setup ->
        val secret = password.text.toString()
        password.text.clear()
        setup.connect(ssid.text.toString(), secret).message()
    }
    action("Use saved network") { setup ->
        password.text.clear()
        setup.connectSaved(ssid.text.toString()).message()
    }
    action("Disconnect Wi-Fi") { it.disconnect().message() }
    action("Read Wi-Fi status") { "Device Wi-Fi status: " + it.status().status }
    action("List saved networks") { setup ->
        networks.removeAllViews()
        val capability = setup.savedCapabilities()
        if (!capability.list) return@action "Listing is unavailable on this device."
        val snapshot = setup.listSaved()
        snapshot.networks.forEach { item ->
            networks.addView(Button(context).apply {
                text = item.ssid + " · " + item.source + if (item.isCurrent) " · current" else ""
                setOnClickListener { ssid.setText(item.ssid); password.text.clear() }
            })
            if (canOfferForget(item.source, item.canForget, capability.forget, item.ssid, capability.maxForgetSsidBytes)) {
                networks.addView(Button(context).apply {
                    text = "Forget " + item.ssid
                    setOnClickListener {
                        android.app.AlertDialog.Builder(context)
                            .setTitle("Forget this saved network?")
                            .setMessage(item.ssid)
                            .setNegativeButton("Cancel", null)
                            .setPositiveButton("Forget") { _, _ ->
                                inspect {
                                    check(session === setup)
                                    networks.removeAllViews()
                                    val result = setup.forget(snapshot.snapshotId, item.reference, item.ssid)
                                    if (result == WiFiConfigResult.Success) "Accepted. List saved networks again to verify."
                                    else "Device declined. Refresh the list before another action."
                                }
                            }.show()
                    }
                })
            }
        }
        "Found " + snapshot.networks.size + " saved networks. Tap a name to select it."
    }
    return ::reset
}

internal fun canOfferForget(source: String, canForget: Boolean, supported: Boolean, ssid: String, limit: Int) =
    source == "personal" && canForget && supported && ssid.encodeToByteArray().size in 1..limit

private fun WiFiConfigResult.message(): String = when (this) {
    WiFiConfigResult.Success -> "Request accepted. Read Wi-Fi status to check the connection."
    WiFiConfigResult.AuthFailed -> "Authentication failed. Check the network password."
    else -> "Device refused the request. Read Wi-Fi status before trying again."
}

/** A host that also owns pairing can hand the complete authenticated confirmation to its session. */
internal suspend fun WiFiSetupSession.afterPairing(confirmation: Fields) =
    onBound(org.json.JSONObject(confirmation).toString())

/** Pass only a response for the current binding from the host's country-aware heartbeat. */
internal suspend fun WiFiSetupSession.afterHeartbeat(response: Fields) =
    handleHeartbeat(org.json.JSONObject(response).toString())
