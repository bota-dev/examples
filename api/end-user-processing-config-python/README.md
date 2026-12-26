# Read end-user processing flags (Python)

Reads whether automatic transcription, summary, embedding and enhancement are on for one end user. It only sends GET requests. See [Auto-processing](https://docs.bota.dev/guides/auto-processing) and [Hierarchical configuration](https://docs.bota.dev/guides/hierarchical-config). Copy [`main.py`](main.py).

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

It prints JSON with `end_user_id`, `source`, a few flags that are `false`, and `selected_processing`:

```json
{
  "auto_transcription": { "enabled": false },
  "auto_summary": { "enabled": false },
  "auto_embedding": { "enabled": false },
  "auto_enhancement": { "enabled": false }
}
```

## Good to know

- Device overrides are not included. For one device, see [processing-config-python](../processing-config-python/).
- A flag that is on does not mean a job ran, will run, or that a provider is allowed. It also does not tell which settings an old recording used.
- `source` is the last level that overrode something in this section, not the source of each field.
- A missing flag stops the run; the script uses no local default and does not retry.
- The output contains the end-user ID. Keep it and the key private, and check in your own app that the caller may read this user.

**Tested:** syntax check only. No automated tests. Not run against the live API.
