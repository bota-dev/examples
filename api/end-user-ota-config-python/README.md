# Read end-user OTA settings (Python)

Reads two over-the-air (OTA) update settings of one end user: is automatic update on, and which OTA source is selected. It only sends GET requests. See [Hierarchical configuration](https://docs.bota.dev/guides/hierarchical-config) and [Get End User](https://docs.bota.dev/api-reference/end-users/get). Copy [`main.py`](main.py).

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

It prints JSON with:

- `selected_ota.auto_update.enabled`: `true` or `false`.
- `selected_ota.source`: `legacy` or `service`, the OTA source in use.
- `source`: a different field. It is the last configuration level that overrode something: `default`, `organization`, `project` or `end_user`.

## Good to know

- Device overrides are not included.
- The settings are intent only. They do not show that a release is available, assigned, delivered or installed.
- The reads are not one snapshot.
- A missing or unknown value stops the run; the script uses no local default and does not retry.
- Keep the key on the server. In your own app, check that the signed-in user may read this end user.

**Tested:** syntax check only. No automated tests. Not run against the live API.
