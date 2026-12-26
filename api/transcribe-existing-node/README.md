# Transcribe an existing recording (Node.js)

Request one transcription of an already uploaded recording and wait for it. A local journal stops a rerun from requesting it twice. See [Create Transcription](https://docs.bota.dev/api-reference/ai/transcriptions/create) and [Get Transcription](https://docs.bota.dev/api-reference/ai/transcriptions/get). Copy [`index.mjs`](index.mjs).

## Run

You need Node.js 22.23.2 or newer, a project API key with `recordings:read`, `transcriptions:write` and `transcriptions:read`, and a recording with status `uploaded` (or `completed`).

```sh
cd api/transcribe-existing-node
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
# edit .env
mkdir -m 700 .state
npm start
```

On Windows, create `.state` and restrict it with ACLs.

| Setting | Meaning |
| --- | --- |
| `BOTA_API_ORIGIN` | Required, for example `https://api.bota.dev`. No path. HTTP is allowed only for localhost. |
| `BOTA_API_KEY` | Project API key. Keep it on the server. |
| `BOTA_PROJECT_ID` | Expected project. |
| `BOTA_END_USER_ID` | Owner of the recording (`eu_...`). |
| `BOTA_RECORDING_ID` | The recording (`rec_...`). |
| `BOTA_TRANSCRIPTION_LANGUAGE` | Optional, such as `en` or `en-US`. |
| `BOTA_TRANSCRIPTION_PROVIDER` | Optional: `deepgram`, `assemblyai` or `elevenlabs`. `whisper` is [retired](https://docs.bota.dev/changelog); it works only to resume an old Whisper job. |
| `TRANSCRIPTION_STATE_PATH` | Optional. Journal file, default `.state/transcription.sqlite`. Its folder must exist and be private. |

## Result

It prints JSON with `transcription_id`, `recording_id`, `status`, `provider`, `language` and `word_count`. The transcript text is not printed. It waits up to 5 minutes. A response over 1 MiB fails.

## Good to know

- A request can cost money. It can also replace an earlier transcription of the recording. Check for existing jobs first, and check that no automatic transcription or other caller is working on it.
- Automatic summaries or other follow-up processing may also run.
- After a timeout or restart, run the same command again. With a saved ID it only reads.
- If the create request fails without an answer, the script stops on every later run. Check the recording's jobs yourself. Do not delete or edit the journal to force a retry.
- A failed job is not replaced.
- `uploaded` status does not prove that the audio was verified. Do not delete your copy because of it.

**Tested:** CI checks syntax only. Local tests (`npm test`) cover the provider and Whisper rules. Not run against the live API.
