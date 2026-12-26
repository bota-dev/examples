# List summaries with Python

List the summary IDs and statuses of one completed transcription. Use it to find a summary before you read it. It checks the chain with [get recording](https://docs.bota.dev/api-reference/recordings/get) and [get transcription](https://docs.bota.dev/api-reference/ai/transcriptions/get), then pages through the summaries list (`GET /v1/summaries?transcription_id=...`, see [OpenAPI](https://docs.bota.dev/api-reference/openapi.json)). It only reads. Copy `main.py`.

## Run

You need Python 3.12 or newer (no packages), a server-side API key with `recordings:read`, `transcriptions:read` and `summaries:read`, and a completed transcription. The script does **not** load `.env` files.

```sh
export BOTA_API_BASE_URL='https://api.bota.dev/v1'
export BOTA_API_KEY='YOUR_SERVER_KEY'
export BOTA_PROJECT_ID='YOUR_PROJECT_ID'
export BOTA_END_USER_ID='eu_...'
export BOTA_RECORDING_ID='rec_...'
export BOTA_TRANSCRIPTION_ID='txn_...'
python3 main.py
```

On PowerShell, use `$env:NAME='value'` and `python main.py`.

| Setting | Value |
| --- | --- |
| `BOTA_API_BASE_URL` | API address ending in `/v1`. HTTPS only. |
| `BOTA_API_KEY` | Project key with the three read scopes. |
| `BOTA_PROJECT_ID` | Expected project. |
| `BOTA_END_USER_ID` | End user who must own the recording. |
| `BOTA_RECORDING_ID` | Source recording. |
| `BOTA_TRANSCRIPTION_ID` | Completed transcription of that recording. |
| `BOTA_MAX_PAGES` | Optional. 1 to 10, default 10. Pages have 20 items. |

## Result

It prints JSON with `summaries` (`id` and `status` only), `pages`, `observed_exhaustion`, `capped`, `stopped_reason` and `atomic_snapshot: false`.

Exit code `0` means the end of the list was reached. Exit code `2` means a page or 200-item limit stopped it. Exit code `1` is an error with no list.

## Good to know

- Summary text is not printed. Get one summary to read it: [get summary](https://docs.bota.dev/api-reference/ai/summaries/get).
- A status of `pending` or `processing` can change later. The script does not wait.
- Before you create a new summary because none is listed, check the exit code.
- The recording and transcription are checked before and after listing. These are separate reads, not a snapshot.
- 10 seconds per request, 60 seconds in total, 1 MiB per response, no retries.
- The output contains private IDs. Keep the key on the server.

**Tested:** CI runs a syntax check only. Not run against the live API.
