# Android recording material adapter

A local Expo module that does the app's HTTP calls and bookkeeping for encrypted
device upload with the Bota App SDK (2.0.0-beta.20). The SDK does the Bluetooth
transfer, the files and the deletion from the device. Copy `android/`, `index.ts`,
`package.json` and `expo-module.config.json`; start reading at
[RecordingSyncHost.kt](android/src/main/java/dev/bota/examples/recordingsync/RecordingSyncHost.kt).

## Run

It is built with the [app](../../README.md). After `npx expo prebuild`, run its tests
from the app's `android/` folder:

```sh
./gradlew :recording-sync:testDebugUnitTest
```

## Result

JavaScript gets only a registration handle, session ID, policy and cloud recording ID.
Upload addresses, headers, manifests and receipts stay in native code.

## Good to know

- Keep the Bota API key on your backend. The app token stays in memory.
- HTTP is allowed only for local development, and redirects are refused.
- The journal is in Android's no-backup folder. Do not delete it to force a retry.
- If it is unclear whether an upload finished and the backend still says `staging`, the
  adapter stops and does not upload again.
- Expired sessions, lost create answers and owner conflicts also stop and need a manual
  check.
- `cancel` stops local work only; the cloud session and recording stay.

**Tested:** JVM unit tests and the app build in CI. No upload from a real device.
