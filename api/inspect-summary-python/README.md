# Inspect summary metadata with Python

Print the status and timestamps of one summary, without its text. Before that, it checks the chain: recording owner, then transcription, then summary. It uses [get recording](https://docs.bota.dev/api-reference/recordings/get), [get transcription](https://docs.bota.dev/api-reference/ai/transcriptions/get) and [get summary](https://docs.bota.dev/api-reference/ai/summaries/get). It only reads. Copy `main.py`.

## Run

You need Python 3.12 or newer (no packages), a server-side API key with `recordings:read`, `transcriptions:read` and `summaries:read` (see [authentication](https://docs.bota.dev/authentication)), and an existing summary. The script does **not** load `.env` files.

```sh
export BOTA_API_BASE_URL='https://api.bota.dev/v1'
export BOTA_API_KEY='YOUR_SERVER_KEY'
export BOTA_PROJECT_ID='proj_...'
export BOTA_END_USER_ID='eu_...'
export BOTA_RECORDING_ID='rec_...'
export BOTA_TRANSCRIPTION_ID='txn_...'
export BOTA_SUMMARY_ID='sum_...'
python3 main.py
```

On PowerShell, use `$env:NAME='value'` and `python main.py`.

| Setting | Value |
| --- | --- |
| `BOTA_API_BASE_URL` | API address ending in `/v1`. HTTPS only. |
| `BOTA_API_KEY` | Project key with the three read scopes. |
| `BOTA_PROJECT_ID` | Expected project (`proj_...`). |
| `BOTA_END_USER_ID` | End user who must own the recording. |
| `BOTA_RECORDING_ID` | Source recording. |
| `BOTA_TRANSCRIPTION_ID` | Transcription of that recording. |
| `BOTA_SUMMARY_ID` | Summary of that transcription. |

## Result

It prints JSON with the summary `id`, `project_id`, `status`, `created_at`, `updated_at`, `started_at`, `completed_at`, a `source` object with the three source IDs, and `atomic_snapshot: false`.

## Good to know

- Any status is printed, including `pending` and `failed`. The script does not wait for completion.
- It reads the recording and transcription again after the summary. If they changed, nothing is printed. These are still separate reads.
- The summary response must contain your `project_id`.
- The API response holds the summary content. The script does not print it.
- 10 seconds per request, 60 seconds in total, 1 MiB per response, no retries.
- The output contains user and resource IDs. Treat it as private.

**Tested:** CI runs a syntax check only. Not run against the live API.
