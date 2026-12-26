# Connect to a device with Kotlin

A small native Android app: scan, pick a device, check its serial number, read its
status and disconnect. It uses the [Bota App SDK](https://docs.bota.dev/api-reference/client-sdks)
(`dev.bota:bota-app-sdk:2.0.0-beta.27`, beta) from Maven Central. Copy
[MainActivity.kt](app/src/main/java/dev/bota/examples/connect/MainActivity.kt).

## Run

You need JDK 17, Android SDK 36, an Android 8+ (API 26) phone with Bluetooth and a
Bota device. No backend or API key.

```sh
./gradlew :app:assembleDebug
./gradlew :app:installDebug   # on Windows use gradlew.bat
```

You can also open this folder in Android Studio and run `app`. There are no settings.

In **Bota Connect**: tap **Enable Bluetooth access**, type the exact serial number
printed on the device, and tap **Scan for 10 seconds**. When the scan ends, tap your
device. Then **Read status** and **Disconnect**.

## Result

The app shows `Verified serial: <serial>` after it connects. **Read status** shows the
status object that the SDK returns.

## Good to know

- The SDK checks the serial number of the connected device and rejects a wrong one.
  The name in the scan list is only a hint.
- Android 12+ asks for Nearby Devices permission. Older versions ask for location, and
  Location may need to be on.
- If you see an error about Bluetooth security support, update the device firmware.
- Close other apps that use the device.
- The app does not reconnect by itself and does not run in the background. After a
  disconnect, scan and pick the device again.
- The app ID is `dev.bota.examples.kotlinconnect`. If install fails because of a
  different signing key, uninstall only this sample.

**Tested:** CI only builds the APK; there are no unit tests. Connect and status were
tried on one Android phone with a Bota Pin on an earlier SDK version, not on beta.27.
