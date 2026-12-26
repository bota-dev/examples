# Mobile recordings: local authenticated backend

A small server for the phone apps. It keeps your Bota API key, uses one fixed end user
and accepts a separate application token. It serves a recording library, audio import
and playback, transcripts, general notes,
[Ask](https://docs.bota.dev/api-reference/ask/create-session), and the routes for
encrypted device sync. Copy [server.mjs](server.mjs), [library.mjs](library.mjs) and
[service.mjs](service.mjs) together with [recordings/backend](../../recordings/backend/);
this folder alone does not run.

## Run

You need Node.js 22.23.2+, a test project and an existing end user. A secret key works.
A restricted key needs `recordings:read`, `transcriptions:read`,
`transcriptions:write`, `summaries:read`, `summaries:write` and, for Ask, `ask:read`
and `ask:write`. Importing audio and device sync also need write access to recordings;
device sync needs device access and `config:read`.

```sh
cd end-to-end/react-native-recording-sync/backend
npm ci
cp .env.example .env   # fill in the values
npm start
```

Create the app token with
`node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.
It must not be your Bota API key.

| Setting | Meaning |
| --- | --- |
| `BOTA_API_BASE_URL` | API address ending in `/v1`, HTTPS. The example file points at production. |
| `BOTA_API_KEY` | Your key. It stays on the server. |
| `BOTA_PROJECT_ID`, `BOTA_END_USER_ID` | The fixed project and end user. |
| `APP_ACCESS_TOKEN` | Token for the app, at least 32 characters. |
| `BOTA_STORAGE_HOSTS` | Exact storage host names, comma-separated. Needed for audio import and playback. |
| `BOTA_DEVICE_ID` | Optional. A bound `dev_*` device; needed only for device sync. |
| `PORT` | Optional, default `8787`. |
| `JOURNAL_PATH` | Optional, default `./data/recording-sync.sqlite`. |
| `LIBRARY_JOURNAL_PATH` | Optional, default `JOURNAL_PATH` plus `.library.sqlite`. |

The server listens on `127.0.0.1` only and refuses browser requests. For an Android
phone on USB, run `adb reverse tcp:8787 tcp:8787`. Stop the server with Ctrl+C, then
run `adb reverse --remove tcp:8787`.

## Result

The app can use these routes with `Authorization: Bearer <APP_ACCESS_TOKEN>`.

| Route | What it does |
| --- | --- |
| `GET /api/library/recordings` and `/:id` | List (20 per page, `cursor`) and read |
| `POST /api/library/uploads` | Import one audio file, at most 25 MiB, with `Content-Type` and `X-File-Name` |
| `GET /api/library/recordings/:id/audio` | WAV of an imported recording |
| `GET`, `POST /api/library/recordings/:id/transcriptions` | Read or request a transcript |
| `GET`, `POST /api/library/transcriptions/:id/summaries` | Read or request general notes |
| `POST /api/library/recordings/:id/ask` | `{question}` about one recording |
| `GET /api/library/operations` and `/:id` | Check saved requests |

Device sync uses `/api/context`, `/api/recordings/*`, `/api/devices/*` and
`/api/transcriptions/:id`; see [service.mjs](service.mjs).

## Good to know

- **Keep the journals.** They stop a second create after a crash or a lost answer. Keep
  each database with its `-wal` and `-shm` files. Deleting them is not a recovery step.
- The journals are tied to the project, end user, API base, and device (device journal)
  or API key (library journal). If you change one, the server refuses the old journal.
  Settle open requests first.
- If an answer to a write is lost, the outcome is unknown. Check it with a `GET`. Some
  cases need a manual check in your project.
- **Uploads and processing are billable.** Use synthetic or consented audio.
- For device sync, set the device's automatic transcription to off and do not change
  it, or the binding, during a run.
- It guards only this one process. Other servers and API clients are not locked out.
- Before production, add user sign-in, per-user authorization, HTTPS and managed secret
  storage. On Windows, protect the data folder with ACLs.

**Tested:** `npm run check` and `npm test` with a fake Bota API, on Linux and Windows in
CI. Device sync and file deletion on a real device were not tested.
