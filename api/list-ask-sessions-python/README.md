# List Ask sessions with Python

List the Ask sessions of one end user, without message content. Use it to find a session ID. It checks the [end user](https://docs.bota.dev/api-reference/end-users/get), then pages through [list sessions](https://docs.bota.dev/api-reference/ask/list-sessions). It only reads. Copy `main.py`.

## Run

You need Python 3.12 or newer (no packages) and a server-side API key that may read end users and Ask sessions (see [authentication](https://docs.bota.dev/authentication)). The script does **not** load `.env` files.

```sh
export BOTA_API_BASE_URL='https://api.bota.dev/v1'
export BOTA_API_KEY='YOUR_SERVER_KEY'
export BOTA_PROJECT_ID='YOUR_PROJECT_ID'
export BOTA_END_USER_ID='eu_...'
python3 main.py
```

On PowerShell, use `$env:NAME='value'` and `python main.py`.

| Setting | Value |
| --- | --- |
| `BOTA_API_BASE_URL` | API address ending in `/v1`. HTTPS, or HTTP on localhost only. |
| `BOTA_API_KEY` | Server-side project key. |
| `BOTA_PROJECT_ID` | Expected project. |
| `BOTA_END_USER_ID` | End user whose sessions you list. |
| `BOTA_LIMIT` | Optional. Sessions per page, 1 to 100, default 20. |
| `BOTA_MAX_PAGES` | Optional. 1 to 20, default 5. |

## Result

It prints JSON with `sessions`, `pages`, `complete`, `stopped_reason` and `atomic_snapshot: false`. Each session has `id`, `scope`, `message_count`, `last_message_at`, `created_at` and `updated_at`. The scope type is `recording`, `selected` or `library`.

Exit code `0` means the list is complete. Exit code `2` means a page or 500-session limit stopped it (`complete: false`). Exit code `1` is an error with no output.

## Good to know

- With the defaults you get at most 100 sessions. Do not treat a list with `complete: false` as all sessions.
- Use [get session](https://docs.bota.dev/api-reference/ask/get-session) to read one session.
- The output shows which recordings a user asked about, and when. Treat it as private.
- In a multi-user app, take the end user from the signed-in user. Keep the key on the server.
- 10 seconds per request, 60 seconds in total, 2 MiB per response and output, no retries.

**Tested:** CI runs a syntax check only. Not run against the live API.
