# Bota Recordings with Kotlin

A small native Android app that reads your recordings, transcripts and general notes
from your own backend. It only reads: no upload, playback, processing, Ask or device
features. Copy these files together:
[LibraryApi.kt](app/src/main/java/dev/bota/examples/recordings/LibraryApi.kt),
[Models.kt](app/src/main/java/dev/bota/examples/recordings/Models.kt),
[LibraryController.kt](app/src/main/java/dev/bota/examples/recordings/LibraryController.kt) and
[LibrarySessions.kt](app/src/main/java/dev/bota/examples/recordings/LibrarySessions.kt).
The backend routes are described in the
[read contract](../../contracts/native-library-read.md).

## Run

You need JDK 17, Android SDK 36 and an emulator or phone with **Android 10 (API 29)**
or newer.

```sh
./gradlew :app:checkDependencyLicenses :app:testDebugUnitTest :app:lintDebug :app:assembleDebug
./gradlew :app:installDebug   # on Windows use gradlew.bat
```

Or open this folder in Android Studio. Tap **Try Sample** to see made-up data with no
backend.

For your own data, start the [combined backend](../../README.md#run-a-client) or the
[mobile backend](../../../react-native-recording-sync/backend/README.md), then:

```sh
adb reverse tcp:5173 tcp:5173   # use 8787 for the mobile backend
```

Enter `http://127.0.0.1:5173` and the backend's `APP_ACCESS_TOKEN`. There are no build
settings.

## Result

A list of recordings. Select one to read its transcript and general notes.

## Good to know

- Never enter your Bota API key. The app refuses `sk_`, `rk_`, `dtok_`, `up_` and
  `rct_` values.
- Only the first page (20 recordings) is shown. The app says when there are more.
- The token and content stay in memory. You sign in again after you leave the app; a
  rotation can also end the session. Screenshots are blocked.
- Release builds need HTTPS. Debug builds also allow HTTP to `127.0.0.1`, `localhost`
  and `::1`.
- A response larger than 2 MiB or slower than 30 seconds is refused. There is no
  automatic retry.
- Keep Apache HttpCore at **5.3.6** (5.4.4 fails on Android 29) and keep the header
  limits in `LibraryApi.kt`. 5.3.6 is in the range of a known advisory; see
  [dependency security](../../../../DEPENDENCY_SECURITY.md#native-reader-http-parser-limits).
- Dependencies are locked and checked by `checkDependencyLicenses`. To change one, see
  [dependency-provenance.json](dependency-provenance.json) and
  [third-party notices](THIRD_PARTY_NOTICES.md).
- Before production, replace the single app token with your own sign-in.

**Tested:** unit tests with local HTTP and TLS servers, lint, license check, APK build
and a few network checks on an API 29 emulator in CI. No live API or phone test.
