# Connect to a device with Flutter

Use Flutter on Android or iOS to find a device, verify its serial number, read its
Wi-Fi status and scan nearby networks. It uses the
[Bota App SDK](https://docs.bota.dev/api-reference/client-sdks) (`bota_app_sdk`
2.0.0-beta.28, beta). Copy [lib/main.dart](lib/main.dart).

For pairing, reconnect, recording, transfers, firmware, settings and diagnostics,
open [Flutter integration scenarios](SCENARIOS.md). Each section links to code
and explains which operations need an authenticated host or a different SDK.
The default app does not perform those writes.

## Run

You need Flutter **3.47.5** (3.44 cannot resolve the SDK) and a Bota device. For
Android: JDK 17, Android SDK 37 and an Android 8+ (API 26) phone. For iOS: a Mac with
Xcode and CocoaPods, and an iPhone with iOS 15+. No backend or API key. There are no
settings.

Android:

```sh
flutter precache --android   # needed before the first build
flutter pub get --enforce-lockfile
flutter run
```

iOS:

```sh
flutter precache --ios
flutter pub get --enforce-lockfile
flutter build ios --debug --no-codesign
flutter run -d <iphone-id>
```

Choose your signing team in `ios/Runner.xcworkspace` before you run on an iPhone.

Tap **Enable Bluetooth access**, type the exact serial number printed on the device,
**Scan for 10 seconds**, and tap your device. Tap **Read status** or **Read Wi-Fi status**.

### Wi-Fi setup

Flutter beta.28 supports Wi-Fi status and device-side scans. It lacks the signed
project country and secure Wi-Fi v2/v3 calls. Keep passwords out of this sample.

To scan on beta.28, first verify country setup for this device and user in
a supported setup app. Release that app's Bluetooth connection and reconnect
here. Tap **Read Wi-Fi status** or confirm country setup and tap **Scan Wi-Fi
networks**. To configure Wi-Fi in Flutter, run the local preview below.

### Optional local SDK preview

With a matching SDK source checkout you can run the Wi-Fi setup panel directly
in this app. The preview uses a temporary copy. The default app stays on
published beta.28. From the SDK root, prepare the matching native artifact
for your target. Use `platforms/android/gradlew -p platforms/android :sdk:publishMavenPublicationToLocalRepository`
for the local Android repository or `tools/apple/build-xcframework.sh`
for iOS. Then return to this example.

```sh
preview=$(node scripts/local-preview.mjs /path/to/app-sdk)
cd "$preview"
flutter pub get
flutter test
flutter run -t lib/preview.dart
```

Enter the HTTPS origin and app token for the [binding example backend](../../end-to-end/device-binding/README.md).
Keep the project API key on the server. Connect an already paired device using
the exact serial. Tap **Scan Wi-Fi**, select or enter an SSID, then use
**Configure WiFi** or **Use saved password**. Check **Wi-Fi status**. Use
**Saved networks** to inspect profiles. Only personal, removable networks
offer a delete button. Confirm the selected network and refresh the list.
**Disconnect Wi-Fi** releases the network and **Disconnect** releases Bluetooth.

[The preview entry point](scripts/preview.dart.in) supplies the authenticated
JSON client. Open `lib/sdk_console.dart` in the temporary copy and find
`WifiSetupPanel` for the SDK calls. The preview opens one session for the
verified binding and runs the reconnect path. Apps that also handle pairing
and heartbeat can supply the panel with complete responses for those events.
The SDK handles country synchronization and write authorization. The Wi-Fi
password stays on the phone and device.

For the rest of the source APIs, open the generated
`lib/scenarios/current_sdk.dart` ([source](scripts/current_sdk.dart.in)).
These methods are separate from the screen. The [preview tests](scripts/current_sdk_test.dart.in)
show the calling sequence. Replace the test services with authenticated,
owner-scoped callbacks. Encrypted v2 transfers also require the host app's
[per-engine native authorizer](NATIVE_UPLOAD.md) and platform permissions.
For marked recordings use local Wi-Fi with BLE retained and supply the
native marker callback. For an ordinary recording, [LocalDelivery](scripts/local_delivery.dart.in)
shows optional offline handover, Bluetooth release and recovery after restart.
The two routes use different authorization. Keep marker documents, upload
authorization and receipts native. For BLE firmware, fetch a one-use OTA grant
inside the SDK callback after the downloaded image passes validation.
See the [scenario guide](SCENARIOS.md).

## Result

`Verified serial: <serial>`, then battery, state and number of pending recordings.
`client.wifi.readStatus(device)` shows the device's connection state and available
network name. `client.wifi.scan(device)` lists nearby names and signal quality.
Neither operation confirms which country the firmware applied.

## Good to know

- The SDK checks the serial number of the connected device. The name in the scan list
  is only a hint.
- The app does not reconnect by itself. After a lost connection, scan and pick the
  device again. A first reconnect can fail; scan again.
- Android 12+ asks for Nearby Devices permission; older versions ask for location.
- The back arrow closes the SDK client. Relaunch the app to connect again.
- When you copy it for iOS, keep `NSBluetoothAlwaysUsageDescription` and the
  `PERMISSION_BLUETOOTH=1` setting in the [Podfile](ios/Podfile).
- The release build is signed with debug keys. Set up your own signing before you
  distribute it.

**Tested:** Static analysis, a license check, widget tests and scenario tests
with a fake SDK platform and backend. Android and iOS builds run in CI. Live
backend and device behavior still need verification.
