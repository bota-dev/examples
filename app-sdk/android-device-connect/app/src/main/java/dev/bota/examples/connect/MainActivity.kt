package dev.bota.examples.connect

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.widget.*
import dev.bota.sdk.BotaConfiguration
import dev.bota.sdk.BotaDeviceClient
import dev.bota.sdk.model.ConnectedDevice
import dev.bota.sdk.model.WiFiConnectionStatus
import kotlinx.coroutines.*

class MainActivity : Activity() {
    private val client = BotaDeviceClient.shared
    private val wifiSession = WiFiSession()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var busy = false
    private var ready = false
    private var closeSetup: (() -> Unit)? = null
    private lateinit var serial: EditText
    private lateinit var output: TextView
    private lateinit var devices: LinearLayout
    private val permissions get() = if (Build.VERSION.SDK_INT >= 31)
        arrayOf(Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT)
    else arrayOf(Manifest.permission.ACCESS_FINE_LOCATION)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val content = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(32, 64, 32, 32) }
        fun button(title: String, action: () -> Unit) { content.addView(Button(this).apply { text = title; setOnClickListener { action() } }) }
        serial = EditText(this).apply { hint = "Exact serial printed on device"; setSingleLine() }
        output = TextView(this).apply { text = "Connect to a device to inspect its Wi-Fi status."; setTextIsSelectable(true) }
        devices = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        content.addView(serial)
        button("Enable Bluetooth access") {
            if (permissions.all { checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }) initialize()
            else requestPermissions(permissions, 1)
        }
        button("Scan for 10 seconds") { perform {
            devices.removeAllViews()
            val seen = mutableSetOf<String>()
            client.devices.startScan().collect { candidate ->
                if (seen.add(candidate.id)) devices.addView(Button(this@MainActivity).apply {
                    text = "${candidate.name ?: "Bota device"} · ${candidate.rssi} dBm"
                    setOnClickListener { perform {
                        val expected = serial.text.toString().trim()
                        require(expected.isNotEmpty())
                        client.devices.connect(expected, candidate)
                    } }
                })
            }
            output.text = "Scan finished. Select a device."
        } }
        content.addView(devices)
        button("Read status") { perform { output.text = client.devices.readStatus().toString() } }
        closeSetup = installWiFiSetup(content, client, ::inspectWiFi)
        if (closeSetup == null) addPublishedWiFiButtons(content, ::button)
        button("Disconnect") { perform { client.devices.disconnect() } }
        content.addView(output)
        setContentView(ScrollView(this).apply { addView(content) })
    }

    private fun addPublishedWiFiButtons(content: LinearLayout, button: (String, () -> Unit) -> Unit) {
        button("Read Wi-Fi status") { inspectWiFi { device ->
            when (client.wifi.readStatus(device).status) {
                WiFiConnectionStatus.Connected -> "Device Wi-Fi connected."
                WiFiConnectionStatus.Connecting -> "Device is joining a network."
                WiFiConnectionStatus.Failed -> "Device Wi-Fi connection failed."
                WiFiConnectionStatus.Idle -> "Device Wi-Fi is idle."
                WiFiConnectionStatus.Disconnected -> "Device Wi-Fi disconnected."
                is WiFiConnectionStatus.Unknown -> "Unknown device Wi-Fi status."
            }
        } }
        button("Scan Wi-Fi on device") { confirmCountrySetup() }
        content.addView(TextView(this).apply {
            text = "Need country or Wi-Fi setup? Disconnect, use the Device binding example, then reconnect here to read status."
        })
    }

    private fun confirmCountrySetup() {
        val capture = wifiSession.selection(serial.text.toString())
        if (capture == null || busy) {
            output.text = "Finish connecting and verify this serial number first."
            return
        }
        AlertDialog.Builder(this)
            .setTitle("Has the device applied its project country?")
            .setMessage("Only scan after successful country setup. This example cannot set or verify the country.")
            .setNegativeButton("Cancel", null)
            .setPositiveButton("Yes, scan") { _, _ ->
                inspectWiFi {
                    val count = wifiSession.scan(
                        capture, countryConfirmed = true,
                        isProvisioned = client.controls::isProvisioned,
                        networkCount = { device -> client.wifi.scanNetworks(device).networks.size },
                    )
                    if (count == null) "Pair the device and confirm country setup before scanning."
                    else "Device found $count networks."
                }
            }.show()
    }

    private fun inspectWiFi(read: suspend (ConnectedDevice) -> String) = perform {
        val capture = wifiSession.selection(serial.text.toString())
        if (capture == null) {
            output.text = "Connect and verify this serial number first."
            return@perform
        }
        output.text = "Waiting for the device…"
        val message = try { read(capture.device) }
        catch (cancelled: CancellationException) { throw cancelled }
        catch (_: Exception) { "Wi-Fi unavailable. Check device support and complete setup before retrying." }
        if (wifiSession.isCurrent(capture)) output.text = message
    }

    private fun initialize() {
        if (ready || busy) return
        busy = true
        scope.launch {
            try {
                client.configure(BotaConfiguration(applicationContext))
                ready = true
                scope.launch {
                    client.devices.connectionUpdates().collect { device ->
                        closeSetup?.invoke()
                        wifiSession.update(device)
                        output.text = device?.let { "Verified serial: ${it.serialNumber}" }
                            ?: "Disconnected. Enter a serial and scan to reconnect."
                    }
                }
            }
            catch (_: Exception) { output.text = "Initialization failed. Check Bluetooth and permissions." }
            finally { busy = false }
        }
    }

    override fun onRequestPermissionsResult(code: Int, names: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(code, names, results)
        if (code == 1 && results.isNotEmpty() && results.all { it == PackageManager.PERMISSION_GRANTED }) initialize()
        else output.text = "Bluetooth access is required. You can grant it in Settings and retry."
    }

    private fun perform(action: suspend () -> Unit) {
        if (!ready || busy) { output.text = "Enable Bluetooth access and wait for the current operation."; return }
        busy = true
        serial.isEnabled = false
        scope.launch {
            try { action() }
            catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { output.text = "Operation failed. Check serial, Bluetooth, and device availability." }
            finally { busy = false; serial.isEnabled = true }
        }
    }

    override fun onDestroy() {
        closeSetup?.invoke()
        scope.cancel()
        // SDK singleton cleanup outlives the cancelled UI jobs; no Activity captured.
        CoroutineScope(Dispatchers.Main).launch { client.destroy() }
        super.onDestroy()
    }
}
