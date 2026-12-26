# List device recording metadata with Kotlin

A small native Android app that connects to your Bota device and lists the recordings
that wait on it: ID, start time, duration and size. It does not download, upload or
delete audio. It uses the [Bota App SDK](https://docs.bota.dev/api-reference/client-sdks)
(`dev.bota:bota-app-sdk:2.0.0-beta.27`, beta). Copy
[MainActivity.kt](app/src/main/java/dev/bota/examples/catalog/MainActivity.kt) and
[CatalogState.kt](app/src/main/java/dev/bota/examples/catalog/CatalogState.kt).

## Run

You need JDK 17, Android SDK 36, an Android 8+ (API 26) phone and a Bota device that
your own application has already paired. No backend or API key.

```sh
sh ./gradlew :app:testDebugUnitTest :app:assembleDebug
sh ./gradlew :app:installDebug   # on Windows use gradlew.bat
```

There are no settings. In **Bota Recording Catalog**: tap **Enable Bluetooth access**,
type the exact serial number, **Scan for 10 seconds**, then tap your device. When the
app reports `Paired`, tap **List recording metadata**.

## Result

A list of pending recordings, each marked as **Legacy** or **Encrypted-v2**, or
`No pending recordings reported by the device.` A failed read shows an error, never a
partial list. Nothing is saved to the phone.

Two more buttons help you to diagnose a device:

- **Read connection settings** shows the Wi-Fi, cellular and upload settings. It writes
  nothing. A setting that is on does not prove that the connection works.
- **Read firmware logs (15 seconds)** shows up to 500 lines or 16 KiB. It needs
  firmware that offers the debug log service.

## Good to know

- **Firmware logs can contain device, network or customer data.** Keep anything you
  copy private.
- The app reads the pairing state again after each connection. If the device is not
  `Paired`, or the read fails, it shows no metadata and disconnects. `Unpaired` does not
  mean that the device is factory-clean.
- Do not use `ConnectedDevice.isProvisioned` for this check. It is always `false` on
  Android. Use `client.controls.readPairingState`.
- `Paired` does not prove who owns the device in your backend.
- **Legacy** does not mean that the audio is not encrypted.
- The SDK sends Bluetooth requests to read the list, so the device does receive data.
- If you see an error about Bluetooth security support, update the device firmware.
- No automatic reconnect. After a disconnect, scan and connect again.

**Tested:** unit tests for the display and state logic, and an APK build in CI. They use
no Bluetooth. An earlier SDK version listed an empty catalog on one phone with a Bota
Pin. A list with recordings was never tried on a device.
