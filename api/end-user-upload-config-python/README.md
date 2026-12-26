# Read end-user upload intent (Python)

Reads four upload settings of one end user. It only sends GET requests and uploads no audio. See [Hierarchical configuration](https://docs.bota.dev/guides/hierarchical-config) and [Get End User](https://docs.bota.dev/api-reference/end-users/get). Copy [`main.py`](main.py).

## Run

You need Python 3.12 or newer and a server-side project key with `end_users:read` and `config:read`. There is nothing to install.

Set the variables in your shell or secret manager (the script does not load `.env` files), then run:

```sh
python3 main.py    # Windows: py -3.12 main.py
```

| Variable | Meaning |
| --- | --- |
| `BOTA_API_BASE_URL` | HTTPS URL ending in `/v1`, for example `https://api.bota.dev/v1`. |
| `BOTA_API_KEY` | `sk_test_*`, `sk_live_*` or `rk_*` project key. |
| `BOTA_PROJECT_ID` | Expected `proj_*` ID. The key selects the project. |
| `BOTA_END_USER_ID` | The end user, `eu_*`. |

## Result

It prints JSON with `source`, flags that are `false`, and `selected_upload`:

| Field | Value |
| --- | --- |
| `streaming_enabled` | boolean |
| `streaming_chunk_kb` | 64 to 1024 |
| `streaming_flush_interval_seconds` | 0 to 255; 0 turns off timed flushing |
| `daily_data_limit_mb` | 0 to 10000 |

## Good to know

- Do not rely on `daily_data_limit_mb`. 0 is documented as unlimited, but levels merge by minimum, so one 0 wins over every positive limit. Released firmware does not enforce the limit.
- Released compatibility firmware uses a fixed 512 KB chunk, whatever `streaming_chunk_kb` says.
- Device overrides are not included, and nothing shows that a device applied these values.
- `source` is the last level that overrode something in this section, not the source of each field.
- A missing or out-of-range value stops the run. There is no retry.
- Keep the key on the server. In your own app, check that the signed-in user may read this end user.

**Tested:** syntax check only. No automated tests. Not run against the live API.
