# Watch an existing summary (Node.js)

Poll one existing summary until it is completed or failed, and print its status. It only reads. See [Get Summary](https://docs.bota.dev/api-reference/ai/summaries/get). Copy [`index.mjs`](index.mjs).

## Run

You need Node.js 22.23.2 or newer, a project API key with `recordings:read`, `transcriptions:read` and `summaries:read` ([authentication](https://docs.bota.dev/authentication)), and a summary of a completed transcription.

```sh
cd api/watch-summary-node
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
# edit .env
npm start
```

All settings are required.

| Setting | Meaning |
| --- | --- |
| `BOTA_API_BASE_URL` | Trusted HTTPS URL ending in `/v1`. |
| `BOTA_API_KEY` | Project API key. Keep it on the server. |
| `BOTA_PROJECT_ID` | Expected project. |
| `BOTA_END_USER_ID` | Owner of the recording (`eu_...`). |
| `BOTA_RECORDING_ID` | Source recording (`rec_...`). |
| `BOTA_TRANSCRIPTION_ID` | The completed transcription (`txn_...`). |
| `BOTA_SUMMARY_ID` | The summary to watch (`sum_...`). |

## Result

```json
{"summary":{"id":"sum_example","project_id":"proj_example","transcription_id":"txn_example","status":"completed"},"outcome":"completed","stop_reason":"terminal_status","successful_polls":1}
```

It polls every 2 seconds, at most 20 times, within 60 seconds. Exit code 0: completed. Exit code 2: `failed`, or time ran out (`outcome: "inconclusive"`). Exit code 1: an error. No summary text is printed.

## Good to know

- A timeout does not mean that the job failed or stopped. Run again with the same IDs. Do not create a new summary because of it.
- Each response is limited to 1 MiB, so a very large transcript or summary makes the run fail.
- In your backend, choose the allowed IDs from your own authentication, not from client input.

**Tested:** install and syntax check only. Not run against the live API.
