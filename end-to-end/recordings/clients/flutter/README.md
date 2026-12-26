# Bota Recordings with Flutter

An Android and iOS recording app: import audio, play it, read a transcript, create a
summary and [ask about one recording](https://docs.bota.dev/api-reference/ask/create-session).
It talks to your own backend, not to Bota directly. Copy
[api.dart](lib/api.dart), [recordings_controller.dart](lib/recordings_controller.dart)
and [recording_media.dart](lib/recording_media.dart).

## Run

You need Flutter **3.47.5**. Android: JDK 17, Android SDK 37 and 35, NDK
`28.2.13676358`, CMake `3.22.1` and an Android 8+ (API 26) phone. iOS: a Mac with Xcode
and CocoaPods, iOS 15+. Run in this folder:

```sh
flutter precache --android
flutter pub get --enforce-lockfile
flutter run
```

For iOS: `flutter precache --ios`, the same `pub get`, then
`flutter build ios --debug --no-codesign`. Choose your signing team in
`ios/Runner.xcworkspace`, then `flutter run -d <iphone-id>`.

Choose **Try sample recordings** to use made-up data with no backend (no import or
playback there).

For your own data, start the [combined backend](../../README.md). For a USB Android
phone:

```sh
adb reverse tcp:5173 tcp:5173
```

In the app, replace the suggested `http://127.0.0.1:8787` with
`http://127.0.0.1:5173` (or keep `8787` for the
[mobile backend](../../../react-native-recording-sync/backend/README.md)), enter the
`APP_ACCESS_TOKEN` and **Connect**. There are no build settings.

## Result

Your recordings. **Import audio** adds one WAV, MP3, M4A, OGG, Opus, WebM or FLAC file
(at most 25 MiB). Open a recording for **Transcript**, **Summary** and **Ask**, or
**Load audio** and **Play audio**.

## Device connection

In live mode, the settings menu has **Device connection**: type the serial number, scan,
connect and read status. It cannot list, transfer or delete recordings. You can use it
**once per app start**; restart the app for another session.

## Good to know

- Never enter your Bota API key. HTTPS is required except for loopback.
- **Uploads and processing are billable**, and nothing is processed automatically.
- **After a timeout or unclear answer, do not send again.** The action stays locked. Use
  **Recent requests**, **Refresh request**, which only reads. Signing out or restarting
  does not clear the backend's records.
- Only imported recordings play, not device or encrypted ones. The temporary audio file
  is deleted when you leave.
- Only the first page of recordings is shown.
- The token stays in memory. Before production, add real user sign-in and your own app
  signing.

Dependency versions and licenses:
[dependency-provenance.json](dependency-provenance.json) and
`node scripts/check-flutter-licenses.mjs`.

**Tested:** analysis, tests with fake and loopback servers, license check, an Android
APK and unsigned iOS builds in CI. No physical device or live API test.
