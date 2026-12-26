# Create an empty Ask session with Python

[Creates one empty Ask session](https://docs.bota.dev/api-reference/ask/create-session) for one recording, and saves its intent in a local SQLite journal first, so a retry cannot create a second session. No message is sent. Copy [`main.py`](main.py).

## Run

You need Python 3.12 or newer, a server-side project key with `ask:read`, `ask:write`, `recordings:read` and `end_users:read`, and a recording that belongs to the configured end user. A transcription is not needed to create the session.

The journal folder must exist and be private. The script does not load `.env` files, so set the variables in your shell or secret manager.

```sh
mkdir -m 700 .state
python3 main.py    # Windows: py -3.12 main.py
```

On Windows, create `.state` yourself and limit it to your user with an ACL; the script cannot check this.

| Variable | Meaning |
| --- | --- |
| `BOTA_API_BASE_URL` | HTTPS URL ending in `/v1`. |
| `BOTA_API_KEY` | Secret or restricted project key. |
| `BOTA_PROJECT_ID` | Expected `proj_*` ID. |
| `BOTA_END_USER_ID` | Owner of the recording, `eu_*`. |
| `BOTA_RECORDING_ID` | The recording, `rec_*`. |
| `BOTA_JOURNAL_PATH` | Optional, default `.state/ask.sqlite`. |
| `BOTA_MAX_PAGES` | Optional, 1 to 20, default 5. Pages of 25 sessions to search. |

## Result

Exit code 0 prints `session_id`, `recording_id`, `end_user_id`, `message_count: 0` and `atomic_snapshot: false`. Exit code 1 prints an error and no IDs.

## Good to know

- The journal is written before the first API call. Even a wrong key or ID on the first run leaves an intent without a session ID, and later runs stop.
- After a timeout, error or crash without a saved ID, check in your project whether a session was created. Do not delete or edit the journal, or change its path, to force a retry: you can create a duplicate.
- With a saved ID, run again as often as you like. The script only reads. It fails if the session has messages, or if it is not found within the page limit.
- The session stays in the cloud until you delete it.
- The journal does not stop other programs from creating sessions or adding messages.
- Keep the key and the journal on your server. Use a local disk, not a network share.

**Tested:** syntax check only. No automated tests. Not run against the live API.
