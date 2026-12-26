# Connect to a device with Flutter

A small Flutter app for Android and iOS: scan, pick a device, check its serial number,
read its status and disconnect. It uses the
[Bota App SDK](https://docs.bota.dev/api-reference/client-sdks) (`bota_app_sdk`
2.0.0-beta.19, beta). Copy [lib/main.dart](lib/main.dart).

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
**Scan for 10 seconds**, and tap your device. Then **Read status** and **Disconnect**.

## Result

`Verified serial: <serial>`, then battery, state and number of pending recordings.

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

**Tested:** analysis, widget tests with a fake SDK, a license check, an Android APK and
unsigned iOS builds in CI. Earlier SDK versions were tried on one Android phone with a
Bota Pin; beta.19 and iOS were not tried on a device.
