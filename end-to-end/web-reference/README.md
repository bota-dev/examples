# Bota Recordings: common web sample app

A React app with a Node.js backend for your own end users: import audio, play it, read a
transcript and general notes, ask a question about one recording, and receive
[webhooks](https://docs.bota.dev/webhooks/overview). It can also connect to a Bota
device from the browser. Your API key stays on the server. Start with
[server/app.mjs](server/app.mjs).

## Run

You need Node.js 22.23.2+ and a full checkout, because the server imports code from
[recordings](../recordings/README.md). Try it with no account:

```sh
cd end-to-end/web-reference
npm ci
npm run demo
```

Open `http://127.0.0.1:5173` (not `localhost`) and select **Open demo**. The demo makes
no external requests, uses made-up results and a test tone, and resets on restart.

### Use your own project

You need a test project, an existing end user and a key. A restricted key needs
`recordings:read`, `recordings:write`, `transcriptions:read`, `transcriptions:write`,
`summaries:read`, `summaries:write` and, for Ask, `ask:read` and `ask:write`; see
[Authentication](https://docs.bota.dev/authentication).

```sh
cp .env.example .env                 # fill in the values
npm run account -- alice eu_YOUR_ID  # prints an access token once
npm run dev                          # or: npm run build && npm start
```

Sign in with the username and token.

| Setting                           | Meaning                                                                   |
| --------------------------------- | ------------------------------------------------------------------------- |
| `APP_MODE`                        | `live`                                                                    |
| `BOTA_API_BASE_URL`               | API address ending in `/v1`, HTTPS                                        |
| `BOTA_API_KEY`, `BOTA_PROJECT_ID` | Server key and its project                                                |
| `BOTA_STORAGE_HOSTS`              | Exact storage host names, comma-separated; needed for upload and playback |
| `WEBHOOK_SECRET`                  | Optional; without it the webhook receiver is off                          |
| `PORT`, `APP_ORIGIN`              | Default `5173` and `http://127.0.0.1:5173`; change both together          |
| `STATE_DIR`, `ACCOUNTS_FILE`      | Optional; default `.state` and `accounts.json`                            |

To serve the web and phone apps together, use the
[combined server](../recordings/README.md) instead. Do not run both on the same state.

## Result

A recording library. Uploading and processing are separate actions.

## Pick a recipe

| Feature                                                                    | Public calls                                           | Backend                                                         | Frontend                                                    |
| -------------------------------------------------------------------------- | ------------------------------------------------------ | --------------------------------------------------------------- | ----------------------------------------------------------- |
| List and read recordings                                                   | `GET /v1/recordings`, `/{id}`                          | [recordings.mjs](../recordings/backend/features/recordings.mjs) | [Recordings.tsx](web/features/recordings/Recordings.tsx)    |
| [Upload audio](https://docs.bota.dev/api-reference/recordings/create)      | create, `upload-url`, storage `PUT`, `upload-complete` | [upload.mjs](server/features/upload.mjs)                        | [Upload.tsx](web/features/uploads/Upload.tsx)               |
| Play an import                                                             | `download-url?format=wav`, storage `GET`               | [playback.mjs](server/features/playback.mjs)                    | [AudioPlayer.tsx](web/features/playback/AudioPlayer.tsx)    |
| [Transcribe](https://docs.bota.dev/api-reference/ai/transcriptions/create) | `GET`, `POST /v1/transcriptions`                       | [processing.mjs](../recordings/backend/features/processing.mjs) | [Transcript.tsx](web/features/transcription/Transcript.tsx) |
| [General notes](https://docs.bota.dev/api-reference/ai/summaries/create)   | `GET`, `POST /v1/summaries`                            | [processing.mjs](../recordings/backend/features/processing.mjs) | [Summaries.tsx](web/features/summaries/Summaries.tsx)       |
| [Ask](https://docs.bota.dev/api-reference/ask/create-session)              | `POST /v1/ask/sessions`, `/{id}/messages`              | [ask.mjs](../recordings/backend/features/ask.mjs)               | [Ask.tsx](web/features/ask/Ask.tsx)                         |
| Webhooks                                                                   | your `POST /webhooks/bota`                             | [webhooks.mjs](server/features/webhooks.mjs)                    | [Activity.tsx](web/features/webhooks/Activity.tsx)          |

Copy a feature with its imports: shared errors, [client.mjs](server/client.mjs),
[auth.mjs](server/auth.mjs) and [store.mjs](server/store.mjs). Keep the owner checks and
the rule that the intent is saved before a write.

## Optional Bluetooth connection

In live mode, open **Devices**, **Prepare Bluetooth**, type the serial number, then
**Connect device** and pick it in the browser. **Read status** shows battery, state and
firmware. It needs desktop Chrome or Edge on HTTPS or localhost, and firmware with the
Bota Identity service `0008`. It only reads: no recording, transfer or pairing. A lost
connection can show late. After a failed cleanup or leaving the page, reload. Copy
[device-session.ts](web/features/devices/device-session.ts) and
[Devices.tsx](web/features/devices/Devices.tsx); the content security policy must allow
`'wasm-unsafe-eval'`.

## Playback contract

**Load audio** plays only your own imported or API-uploaded recordings with a verified
upload, no device and no encryption. The server asks for a WAV export (at most 25 MiB),
which can create a converted copy, and never gives the signed storage URL to the
browser. To adapt it, copy
[playback.mjs](../recordings/backend/features/playback.mjs) with its checks, not only
the `<audio>` element.

## Good to know

- **Uploads and processing are billable.** Use synthetic or consented audio. Audio is at
  most 25 MiB: WAV, MP3, M4A, OGG, Opus, WebM or FLAC.
- **The same upload, job or question is never sent twice**, also after a restart. After
  an unclear answer, **Refresh** only reads. **Do not delete `.state`** or change the
  key, project or account mapping to force a retry; check in your project instead.
- A pending upload verification (`425`) is only re-checked, not completed again.
- `.env`, `accounts.json` and `.state` are private. On Windows, set ACLs yourself. Add
  accounts while the server is stopped, and keep a backup.
- Webhooks need a public HTTPS address in front of this server. The receiver verifies
  the signature and starts no jobs.
- The sign-in is a single-process example with sessions in memory. For production use
  your own identity provider and a shared session store.
- Check generated notes and answers before you rely on them.

**Tested:** format, lint, server and UI tests with fakes, build and license check in CI
on Linux and Windows. One synthetic WAV file was once uploaded, transcribed, summarized
and asked about on the live API. Browser audio decoding and Bluetooth on a real device
were not tested.
