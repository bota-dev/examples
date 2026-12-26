# Mobile recording app samples: React Native and Flutter

A small backend and two phone apps for a recording library with transcript, summary and
[Ask](https://docs.bota.dev/api-reference/ask/create-session). The React Native app on
Android can also move an encrypted recording from your Bota device to the cloud with the
[Bota App SDK](https://docs.bota.dev/api-reference/client-sdks).

| Part | Where | Device features |
| --- | --- | --- |
| Backend | [backend](backend/README.md) | Keeps the API key |
| React Native app | [recordings/clients/react-native](../recordings/clients/react-native/README.md) | Encrypted device sync, Android only |
| Flutter app | [recordings/clients/flutter](../recordings/clients/flutter/README.md) | Connect and read status only |

Use a full checkout of this repository, because the backend imports shared code from
[recordings](../recordings/README.md). Copy `backend/` together with
`recordings/backend/`.

## Run

To try the apps without any account, follow an app README and choose
**Try sample recordings**. Sample mode makes no network or device calls.

For your own data, you need Node.js 22.23.2+, a test project, an end user and an API
key. Start the backend (settings are in its [README](backend/README.md)):

```sh
cd end-to-end/react-native-recording-sync/backend
npm ci
cp .env.example .env   # fill in the values
npm start
```

For an Android phone on USB, then run the app:

```sh
adb reverse tcp:8787 tcp:8787
cd ../../recordings/clients/react-native
npm ci
npm run android
```

In the app, enter `http://127.0.0.1:8787` and your `APP_ACCESS_TOKEN`.

You can also use the [combined backend](../recordings/README.md) for the web and phone
apps. Do not run both backends on the same journals.

## Sync a recording from a device (Android)

You also need:

- `BOTA_DEVICE_ID` of a device that is already paired and bound to the end user.
- Firmware that supports encrypted upload v2.
- Automatic transcription **off** for that device, and a transcription provider set up
  in the project.
- A recording that is synthetic, or that you have consent to use.

In the app: open **Device**, **Enable device access**, scan and connect. List the
encrypted recordings, choose one and tap **Sync selected recording**. Then go back to
the library and start transcription.

## Result

The recording appears in your project. **After a verified sync, the device deletes its
copy.** Transcription is a separate step that you start.

## Good to know

- **Upload and transcription create billable cloud data.** A failed test can leave the
  recording in the cloud and on the device. The app deletes no cloud data.
- **Do not delete the backend journals or the app's data to force a retry.** They record
  what was already sent. An unclear create or upload stops and needs a manual check.
- **Stop** cancels only the work on the phone, not a cloud job.
- A lost connection, expired session or changed device binding can need a manual check.
  Do not change the binding during a test.
- A successful upload request is not proof that the source can be deleted; the SDK waits
  for a signed receipt.
- The application token is for local development. Use real sign-in and HTTPS before you
  host this for users.
- This sample does not pair devices, start or stop recording, or upload over Wi-Fi or
  4G.
- On Windows, use a short checkout path, or the React Native native build can fail.

**Tested:** backend, app and native adapter tests with fake APIs, and app builds in CI.
One Android phone connected and listed an empty device with an earlier SDK version.
Upload from a real device was never tested.
