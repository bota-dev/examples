# Inspect an existing Ask session with Python

Print the metadata of one Ask session that belongs to one recording: message count and timestamps, without any messages. It checks the recording owner with [get recording](https://docs.bota.dev/api-reference/recordings/get), finds the session with [list sessions](https://docs.bota.dev/api-reference/ask/list-sessions), then calls [get session](https://docs.bota.dev/api-reference/ask/get-session). It only reads. Copy `main.py`.

## Run

You need Python 3.12 or newer (no packages), a server-side API key that may read the recording and Ask sessions (see [authentication](https://docs.bota.dev/authentication)), and an existing session on that recording. The script does **not** load `.env` files.

```sh
export BOTA_API_BASE_URL='https://api.bota.dev/v1'
export BOTA_API_KEY='YOUR_SERVER_KEY'
export BOTA_PROJECT_ID='YOUR_PROJECT_ID'
export BOTA_END_USER_ID='eu_...'
export BOTA_RECORDING_ID='rec_...'
export BOTA_SESSION_ID='as_...'
python3 main.py
```

On PowerShell, use `$env:NAME='value'` and `python main.py`.

| Setting | Value |
| --- | --- |
| `BOTA_API_BASE_URL` | API address ending in `/v1`. HTTPS only. |
| `BOTA_API_KEY` | Server-side project key. |
| `BOTA_PROJECT_ID` | Expected project. |
| `BOTA_END_USER_ID` | End user who must own the recording. |
| `BOTA_RECORDING_ID` | Recording of the session. |
| `BOTA_SESSION_ID` | Session to read. |
| `BOTA_LIMIT` | Optional. Sessions per page, 1 to 100, default 20. |
| `BOTA_MAX_PAGES` | Optional. 1 to 10, default 5. |

## Result

It prints JSON with a `session` object (`id`, `scope`, `message_count`, `last_message_at`, `created_at`, `updated_at`), the number of list pages read before and after, `atomic_snapshot: false` and `historical_authorization_proof: false`.

## How it works

1. Check the recording and its owner.
2. List the end user's sessions for this recording until the session is found.
3. Read the session.
4. Repeat steps 2 and 1. Any mismatch stops with no output.

## Good to know

- Only sessions scoped to exactly this one recording are accepted.
- If the session is beyond the page or 500-session limit, you get an error. Raise `BOTA_MAX_PAGES` or `BOTA_LIMIT`.
- The reads are separate. The result does not prove who had access in the past.
- The output contains IDs and activity times. Treat it as private.
- 10 seconds per request, 60 seconds in total, 1 MiB per response, no retries.

**Tested:** CI runs a syntax check only. Not run against the live API.
