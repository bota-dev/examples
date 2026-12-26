# Watch an existing transcription (Python)

Poll one existing transcription until it is completed or failed, and print its status. It only reads. See [Get Transcription](https://docs.bota.dev/api-reference/ai/transcriptions/get). Copy [`main.py`](main.py).

## Run

You need Python 3.12 or newer (no packages) and a project API key with `recordings:read` and `transcriptions:read`. The script does not load `.env` files.

```sh
cd api/watch-transcription-python
export BOTA_API_BASE_URL=https://api.bota.dev/v1
export BOTA_API_KEY=sk_test_...   # your key
export BOTA_END_USER_ID=eu_...
export BOTA_RECORDING_ID=rec_...
export BOTA_TRANSCRIPTION_ID=txn_...
python3 main.py
```

In PowerShell, set the variables with `$env:NAME`.

| Setting | Meaning |
| --- | --- |
| `BOTA_API_BASE_URL` | API URL ending in `/v1`. HTTP is allowed only for localhost. |
| `BOTA_API_KEY` | Project API key. Keep it on the server. |
| `BOTA_END_USER_ID` | Owner of the recording. |
| `BOTA_RECORDING_ID` | Source recording. |
| `BOTA_TRANSCRIPTION_ID` | The transcription to watch. |

## Result

```json
{"transcription":{"id":"txn_example","recording_id":"rec_example","status":"completed","word_count":6},"outcome":"completed","stop_reason":"terminal_status","successful_polls":1}
```

It polls every 2 seconds, at most 20 times, within 60 seconds. Exit code 0: completed. Exit code 1: the job `failed`, or an error. Exit code 2: time ran out (`outcome: "inconclusive"`). No transcript text is printed.

## Good to know

- A timeout does not mean that the job failed or stopped. Run again with the same IDs. Do not create a second job because of it.
- Each response is limited to 1 MiB, so a very long transcript makes the run fail.
- In your backend, choose the allowed IDs from your own authentication, not from client input.
- DNS and connection setup can make a run take longer than 60 seconds.

**Tested:** syntax check only. Not run against the live API.
