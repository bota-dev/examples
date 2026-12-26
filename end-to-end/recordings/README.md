# Bota Recordings: integrated sample

One Node.js server for the web app and the phone apps: a recording library, audio
import and playback, transcripts, general notes and
[Ask](https://docs.bota.dev/api-reference/ask/create-session). Your Bota API key stays
on the server. Start with [backend/main.mjs](backend/main.mjs).

| API calls                                                                                                                                        | File to copy                                                                                                           |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| [List and read recordings](https://docs.bota.dev/api-reference/recordings/list)                                                                  | [recordings.mjs](backend/features/recordings.mjs)                                                                      |
| Import and play audio                                                                                                                            | [upload.mjs](backend/features/upload.mjs), [playback.mjs](backend/features/playback.mjs), [http.mjs](backend/http.mjs) |
| [Transcripts](https://docs.bota.dev/api-reference/ai/transcriptions/create) and [notes](https://docs.bota.dev/api-reference/ai/summaries/create) | [processing.mjs](backend/features/processing.mjs)                                                                      |
| Ask one recording                                                                                                                                | [ask.mjs](backend/features/ask.mjs)                                                                                    |

## Run a client

| Client                                         | What it does                             |
| ---------------------------------------------- | ---------------------------------------- |
| [Web (React)](../web-reference/README.md)      | Import, playback, transcript, notes, Ask |
| [React Native](clients/react-native/README.md) | The same; device sync on Android only    |
| [Flutter](clients/flutter/README.md)           | The same; device connect and status only |
| [Kotlin](clients/android-kotlin/README.md)     | Read-only: library, transcript, notes    |
| [Swift](clients/apple-swift/README.md)         | Read-only: library, transcript, notes    |

Every phone app has a sample mode that needs no server.

## Run an application

You need Node.js 22.23.2+ and a full checkout: this server imports code from
[web-reference](../web-reference/README.md) and the
[mobile backend](../react-native-recording-sync/backend/README.md).

```sh
cd end-to-end/web-reference
npm ci
cd ../recordings
npm ci
npm run demo
```

Open `http://127.0.0.1:5173` and select **Open demo**. The demo uses made-up data in
memory. It serves only the web app.

### Use your own project

1. Stop any other web or mobile backend.
2. Copy `.env.example` to `.env` and fill it in. Folder settings must be absolute paths.
3. Create a sign-in for the web app: `npm run account -- <username> <eu_id>`. It prints
   an access token once.
4. **First time only**, with none of the three journals present:
   `npm run initialize`. Their parent folders must exist and be private (`chmod 700`).
5. Start with `npm run dev`, or build the web app (`npm run build` in `web-reference`)
   and then `npm start`.

| Setting                                                | Meaning                                                                                                   |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| `APP_MODE`                                             | `live`                                                                                                    |
| `WEB_LAUNCH_DIR`, `MOBILE_LAUNCH_DIR`                  | The `web-reference` folder and the mobile `backend` folder                                                |
| `WEB_ACCOUNTS_FILE`, `WEB_STATE_DIR`                   | Optional; default `accounts.json` and `.state` in the web folder                                          |
| `MOBILE_JOURNAL_PATH`, `MOBILE_LIBRARY_JOURNAL_PATH`   | Optional; default `data/recording-sync.sqlite` in the mobile folder, and that path plus `.library.sqlite` |
| `BOTA_API_BASE_URL`, `BOTA_API_KEY`, `BOTA_PROJECT_ID` | API address ending in `/v1`, key and project                                                              |
| `BOTA_STORAGE_HOSTS`                                   | Exact storage hosts, needed for import and playback                                                       |
| `BOTA_END_USER_ID`                                     | The end user of the phone apps; one web account must map to this user                                     |
| `MOBILE_ACCOUNT_USERNAME`                              | Needed only if several accounts map to that user                                                          |
| `APP_ACCESS_TOKEN`                                     | Token for the phone apps, at least 32 characters                                                          |
| `BOTA_DEVICE_ID`                                       | Optional, for device sync                                                                                 |
| `PORT`, `APP_ORIGIN`                                   | Default `5173`; change both together                                                                      |
| `WEBHOOK_SECRET`                                       | Optional, enables the webhook receiver                                                                    |

For a phone on USB, run `adb reverse tcp:5173 tcp:5173` and enter
`http://127.0.0.1:5173` in the app (the apps suggest port `8787`).

## Result

The server prints `Bota Recordings combined (<mode>): <address>`. Stop it with Ctrl+C;
it finishes open work before it closes the journals.

## Good to know

- **Do not delete, replace or edit the journals** to make the server start. All three
  must exist on every start. Restore the old settings instead. `initialize` does not
  migrate or rekey anything.
- **If you have device captures made against port `8787`**, keep that address: set
  `PORT=8787` and `APP_ORIGIN=http://127.0.0.1:8787`.
- A processing or Ask request already recorded by the web or phone side is refused on
  the other side. Separate servers, other API clients and automatic processing are not
  coordinated.
- **Uploads and processing are billable.** Use synthetic or consented audio.
- It listens on `127.0.0.1` only. This is a local sample, not a production sign-in
  system.
- Keep `.env`, accounts and journals private. On Windows, set ACLs yourself.
- Outside demo mode, the server refuses a checkout in a folder that other users can
  change; the message shows the `chmod` command to run.

## Check the code

```sh
npm ci
npm run license-check
npm run check
npm run lint
npm run format:check
npm test
```

**Tested:** these checks run on Linux and Windows in CI with local fixtures. They do not
call the live API.
