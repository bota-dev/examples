# List one owner's recording metadata with Python

List the recordings of one end user with status and duration. It pages through [list recordings](https://docs.bota.dev/api-reference/recordings/list) and only reads. Copy `main.py`.

## Run

You need Python 3.12 or newer (no packages) and a server-side API key with `recordings:read`. The script does **not** load `.env` files.

```sh
export BOTA_API_BASE_URL='https://api.bota.dev/v1'
export BOTA_API_KEY='YOUR_SERVER_KEY'
export BOTA_END_USER_ID='eu_...'
python3 main.py
```

On PowerShell, use `$env:NAME='value'` and `python main.py`.

| Setting | Value |
| --- | --- |
| `BOTA_API_BASE_URL` | API address ending in `/v1`. HTTPS, or HTTP on localhost only. |
| `BOTA_API_KEY` | Project key with `recordings:read`. |
| `BOTA_END_USER_ID` | Owner of the recordings (`eu_...`). |
| `BOTA_LIMIT` | Optional. Page size, 1 to 100, default 20. |
| `BOTA_MAX_PAGES` | Optional. 1 to 50, default 5. |

## Result

It prints JSON with `recordings`, `pages`, `complete`, `stopped_reason` and `atomic_snapshot: false`. Each recording has its ID, status, duration, recording time and creation time.

Exit code `0` means the end of the list was reached. Exit code `2` means the page limit stopped it (`complete: false`). Exit code `1` is an error with no list.

## Good to know

- With the defaults you get at most 100 recordings. Do not treat output with `complete: false` as all of them.
- The list is not a snapshot; recordings can change while you page.
- The status does not prove that the audio is intact or processed.
- Keep the key on the server. In a multi-user app, take the end user from the signed-in user.
- The output is private data. Protect it.
- 10 seconds per request, 60 seconds in total, 2 MiB per page, no retries.

**Tested:** CI runs a syntax check only. Not run against the live API.
