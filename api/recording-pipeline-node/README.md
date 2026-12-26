# Observe one recording pipeline (Node.js)

Read one recording, its transcription and its summary, check that they belong together, and print their statuses. Use it to see where one recording stands. See [Get Recording](https://docs.bota.dev/api-reference/recordings/get), [Get Transcription](https://docs.bota.dev/api-reference/ai/transcriptions/get) and [Get Summary](https://docs.bota.dev/api-reference/ai/summaries/get). Copy [`index.mjs`](index.mjs).

## Run

You need Node.js 22.23.2 or newer, a project API key with `recordings:read`, `transcriptions:read` and `summaries:read`, and an existing recording, transcription and summary.

```sh
cd api/recording-pipeline-node
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
# edit .env
npm start
```

All settings are required.

| Setting | Meaning |
| --- | --- |
| `BOTA_API_BASE_URL` | Your trusted API URL ending in `/v1`, for example `https://api.bota.dev/v1`. HTTP is allowed only for localhost. |
| `BOTA_API_KEY` | Project secret or restricted key. Keep it on the server. |
| `BOTA_PROJECT_ID` | The expected project ID. |
| `BOTA_END_USER_ID` | Owner of the recording (`eu_...`). |
| `BOTA_RECORDING_ID` | The recording (`rec_...`). |
| `BOTA_TRANSCRIPTION_ID` | A transcription of that recording (`txn_...`). |
| `BOTA_SUMMARY_ID` | A summary of that transcription (`sum_...`). |

Take the IDs from your own records. Get Recording does not list its jobs.

## Result

It prints one JSON object: `observed_at`, `atomic_snapshot: false`, `project_id`, `recording`, `transcription` and `summary`, each with IDs, `status` and timestamps. No audio, transcript or summary text is printed. The exit code is 0 after a successful read, even if a job status is `failed`, and 1 on any error.

## Good to know

- The three statuses are separate. A finished transcription does not change the recording status.
- Do not delete your copy of the audio because of this output. `status: "uploaded"` alone does not prove that the file was verified.
- An error or timeout does not mean that a job failed.
- Each response is limited to 1 MiB, so a very large transcript or summary makes the run fail. All four reads share 30 seconds.
- In your backend, check the caller and choose the allowed IDs yourself. The output contains private IDs.

**Tested:** install and syntax check only. Not run against the live API.
