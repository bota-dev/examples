# Bota Recordings · Swift

A small SwiftUI app for iOS and macOS that reads your recordings, transcripts and
general notes from your own backend. It only reads and has no third-party packages.
The code is in [Sources/BotaRecordings](Sources/BotaRecordings).

## Run

You need a Mac with **Xcode 26.3** (Swift 6). macOS 13+ or iOS 15+.

```sh
bash build.sh
open BotaRecordings.app
```

For iOS, open `ios/BotaRecordings.xcodeproj`, choose the **BotaRecordings** scheme and
run on a simulator. To run on an iPhone, set your signing team. `bash build-ios.sh`
builds both iOS targets without signing.

Choose **Open Sample** to see made-up data with no backend. For your own data:

1. Start the [combined backend](../../README.md#run-an-application) or the
   [mobile backend](../../../react-native-recording-sync/backend/README.md). The
   combined demo does not accept app tokens.
2. Enter the backend origin, for example `https://your-backend.example`, and its
   `APP_ACCESS_TOKEN`.
3. Choose **Connect to Live library**.

## Result

A list of recordings. Select one to read its transcript and general notes.

## Copy into your application

Copy the whole folder for a standalone app. For an existing app, copy the files in
`Sources/BotaRecordings` and replace the `@main` app in `App.swift` with your own entry
point. Keep the model at application scope, so a failed cleanup is not forgotten when a
window closes. Set your own bundle identifier.

The dependency check, `node scripts/check-dependencies.mjs` (Node.js 22.23.2), fails
when you add a package.

## Good to know

- Never put your Bota API key in the app. The app refuses `sk_`, `rk_`, `dtok_`, `up_`
  and `rct_` values.
- HTTP works only for `localhost`, `127.0.0.1` and `[::1]`. A real iPhone needs an
  HTTPS backend.
- Only the first page (20 recordings) is shown.
- The token stays in memory. It is discarded when the window goes inactive, so sign in
  again. If cleanup fails, restart the app.
- A response larger than 2 MiB or slower than 30 seconds is refused. No retries.
- It asks for no Bluetooth or microphone permission.

**Tested:** unit tests with a local test server, a macOS build and unsigned iOS builds
in CI. No live API, iPhone or device test.
