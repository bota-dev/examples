# Bota Recordings — React Native Android and iOS app

A recording app with a library, audio import and playback, **Transcript**, **Summary**
and [**Ask**](https://docs.bota.dev/api-reference/ask/create-session) tabs. On Android it
can also sync encrypted recordings from a Bota device with the
[Bota App SDK](https://docs.bota.dev/api-reference/client-sdks) (2.0.0-beta.20). It
talks to your own backend. Copy [library-api.ts](library-api.ts) and
[recordings-controller.ts](recordings-controller.ts); for the whole app, copy this
folder.

## Run

You need Node.js 22.23.2+, and JDK 17 with the Android SDK, or a Mac with Xcode and
CocoaPods. Expo Go does not work.

```sh
cd end-to-end/recordings/clients/react-native
npm ci
npm run android
```

iOS:

```sh
npm ci
npm run prebuild:ios
npm run ios
```

`android/` and `ios/` are generated. Rebuild after you change native dependencies or
`app.json`. When you copy the app, include `modules/`, `scripts/`, `vendor/` and the
lockfile. Keep npm install scripts on; they check the patched build tools (see
[signing tools](../../../../docs/native-expo-signing-replacement.md) and
[Metro](../../../../docs/metro-public-matching-removal.md)).

Choose **Try sample recordings** to use made-up data with no backend or Bluetooth.

For your own data, start a [backend](../../README.md#run-an-application). The app
suggests `http://127.0.0.1:8787`, the
[mobile backend](../../../react-native-recording-sync/backend/README.md). For the
combined backend enter `http://127.0.0.1:5173`. Forward the same port, for example
`adb reverse tcp:8787 tcp:8787`. An iPhone needs an HTTPS address. Then enter the
`APP_ACCESS_TOKEN` and tap **Connect backend**.

**If you have device captures not yet finished, keep the same backend address.** It is
part of their recovery identity. Do not delete or edit journals.

## Result

Your recordings. **Choose and upload audio** adds a WAV, MP3, M4A, OGG, Opus, WebM or
FLAC file (at most 25 MiB). Select a recording to start a transcript, summary or
question, or **Load audio** and **Play audio**.

## Device recordings (Android)

Tap **Device**, then **Enable device access**. You need the backend's device setup and a
compatible device; see the
[requirements](../../../react-native-recording-sync/README.md).

**A verified sync deletes the recording from the device.** Use only synthetic or
consented audio. **Back to recordings** cancels work and closes the SDK. If closing
fails, restart the app.

## Good to know

- Never enter your Bota API key.
- **Uploads and processing are billable.**
- **After an unclear failure, there is no resend button.** Refresh the saved request;
  it only reads. An unknown ID needs a check of the backend journal.
- Signing out clears the app, not the cloud jobs or the backend's records.
- Only imported recordings play. Audio pauses in the background. Your picked file is
  never deleted.
- The recording list comes in pages; load more with the button.
- The iOS JavaScript export needs more memory:
  `NODE_OPTIONS=--max-old-space-size=4096 npm run export:ios`.
- On Windows use a short checkout path for the native build. iOS builds need a Mac.
- Before production, replace the app token with per-user sign-in.

**Tested:** type check, unit tests, license check, native adapter tests, an Android APK
and an iOS simulator build in CI. Not tested with real phone audio or device upload.
