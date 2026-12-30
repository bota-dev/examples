# Connect to a device with Kotlin

This Android app verifies a device by serial number, reads its status and asks the
device to scan for Wi-Fi. It uses the [Bota App SDK](https://docs.bota.dev/api-reference/client-sdks)
(`dev.bota:bota-app-sdk:2.0.0-beta.28`, beta) from Maven Central. Copy
[MainActivity.kt](app/src/main/java/dev/bota/examples/connect/MainActivity.kt) and
[WiFiSession.kt](app/src/main/java/dev/bota/examples/connect/WiFiSession.kt).

See the [Kotlin scenario guide](SCENARIOS.md) for pairing, automatic reconnect,
recording, encrypted sync, firmware updates and diagnostic examples. These
functions compile with the app. Your app supplies authentication, storage
and user consent for actions beyond the buttons shown here.

## Run

You need JDK 17, Android SDK 36, an Android 8+ (API 26) phone with Bluetooth and a
Bota device. No backend or API key.

```sh
./gradlew :app:testDebugUnitTest :app:assembleDebug
./gradlew :app:installDebug   # on Windows use gradlew.bat
```

You can also open this folder in Android Studio and run `app`. There are no settings.

In **Bota Connect**: tap **Enable Bluetooth access**, type the exact serial number
printed on the device, and tap **Scan for 10 seconds**. When the scan ends, tap your
device. Tap **Read status** or **Read Wi-Fi status**. On a configured device,
tap **Scan Wi-Fi on device**. Confirm **Yes, scan** only after the device has
applied its project country. The app checks the current pairing over Bluetooth
before each scan. Tap **Disconnect** when done.

## Result

The app shows `Verified serial: <serial>` after it connects. **Read status** shows the
status object that the SDK returns. The Wi-Fi buttons show the device's connection
state and the number of networks it found. The app discards late results after
a disconnect or a new connection.

## Optional local SDK preview

This debug-only mode uses a local Android SDK build with `wifi.setupSession`,
saved network management, authorized recording controls, local Wi-Fi transfer
and Bluetooth firmware update with SHA-256 and a release grant.
The default build continues to use the published beta.28 package. Use a checkout
of the App SDK containing the new APIs and its matching Rust core. Follow its
Android toolchain instructions, including JDK 17 and the pinned NDK.

```sh
# From this example directory, set SDK to your local App SDK checkout.
SDK=/absolute/path/to/app-sdk
(cd "$SDK/platforms/android" && ./gradlew :sdk:publishMavenPublicationToLocalRepository)
./gradlew -PbotaLocalMaven="$SDK/target/android-m2" :app:testDebugUnitTest :app:assembleDebug
./gradlew -PbotaLocalMaven="$SDK/target/android-m2" :app:installDebug
```

The local build keeps its existing version. The Gradle property selects the local
repository exclusively for the Bota SDK. Omit it to return to Maven Central.

1. Use an existing binding for the same user on the
   [example backend](../../end-to-end/device-binding/README.md#run-the-backend).
   Expose it over trusted HTTPS. Disconnect other apps from the device.
2. Connect by verified serial. Enter your backend's HTTPS origin and its
   `APP_ACCESS_TOKEN`. Never enter a Bota API key. Tap **Open Wi-Fi setup**. The app looks up ownership and creates one setup session. A
   reconnect requests a fresh signed country without repeating pairing.
3. Tap **Scan Wi-Fi on device**, select a network or enter its name. Use **Join
   network** with a password or leave it empty for an open network. **Use saved
   network** asks the device to reuse saved credentials. The SDK attempts
   country delivery before scanning and requires success before either join.
4. Tap **List saved networks** on supported devices. Tap a name, then **Use saved
   network** to join. Confirm **Forget** only for an eligible personal network
   you intend to remove. List again to verify.
5. Tap **Read Wi-Fi status** to check association. **Disconnect Wi-Fi** keeps
   the Bluetooth link. **Clear app session** drops the authenticated session.
   Open setup again after reconnecting or changing accounts.

Copy [WiFiSetup.kt](app/src/preview/java/dev/bota/examples/connect/WiFiSetup.kt)
and [Backend.kt](app/src/preview/java/dev/bota/examples/connect/Backend.kt).
For a new pairing pass the full confirmation JSON to `session.onBound`. If your
app already sends scoped heartbeats, pass each response for this connection to
`session.handleHeartbeat`. Do not log or persist credentials or callback payloads.

[PreviewScenarios.kt](app/src/preview/java/dev/bota/examples/connect/PreviewScenarios.kt)
contains callable recording, local transfer and firmware methods. The local
transfer supports marked sources while retaining BLE. For an ordinary unmarked
recording with handover enabled, [OfflineCapture.kt](app/src/preview/java/dev/bota/examples/connect/OfflineCapture.kt)
separates capture, cloud recovery and device confirmation. Read the
[firmware and backend requirements](SCENARIOS.md#local-wi-fi-transfer) first. Your host
supplies permission UI, user confirmation, durable transfer ownership and
authenticated business callbacks. See the [Kotlin guide](SCENARIOS.md) for the
inputs and verification steps. These methods do not run on app launch.

## Good to know

- **Wi-Fi setup** requires signed project country delivery and a separate grant
  for network credentials. The published Kotlin beta.28 supports status and
  scanning. Neither sends a country code. Use the [local SDK preview](#optional-local-sdk-preview)
  for signed country delivery and secure network changes.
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

The published and preview debug APKs built locally. Tests cover device selection,
scan admission and the preview's HTTPS request restrictions. An earlier SDK version was tried on
one Android phone with a Bota Pin. Wi-Fi and beta.28 still need a device test.
