# Read OTA configuration (Python)

Print the firmware auto-update setting that applies to one device after [hierarchical config](https://docs.bota.dev/guides/hierarchical-config). It uses get device, then `GET /v1/devices/{id}/config/ota` (see [OpenAPI](https://docs.bota.dev/api-reference/openapi.json) and [firmware updates](https://docs.bota.dev/guides/firmware-updates)). It only reads. Copy `main.py`.

## Run

You need Python 3.12 or newer (no packages), a server-side API key with `devices:read` and `config:read`, and a device bound to the end user. The script does **not** load `.env` files.

```sh
export BOTA_API_BASE_URL='https://api.bota.dev/v1'
export BOTA_API_KEY='YOUR_SERVER_KEY'
export BOTA_PROJECT_ID='proj_...'
export BOTA_END_USER_ID='eu_...'
export BOTA_DEVICE_ID='dev_...'
python3 main.py
```

On PowerShell, use `$env:NAME='value'` and `python main.py`.

| Setting | Value |
| --- | --- |
| `BOTA_API_BASE_URL` | API address ending in `/v1`. HTTPS only. |
| `BOTA_API_KEY` | Project key with both read scopes. |
| `BOTA_PROJECT_ID` | Expected project (`proj_...`). |
| `BOTA_END_USER_ID` | End user the device is bound to. |
| `BOTA_DEVICE_ID` | Cloud device ID (`dev_...`). |

## Result

It prints JSON with `selected_ota` (`auto_update.enabled` and `source`, which is `legacy` or `service`), the outer `source`, and labels such as `device_applied_state_verified: false`.

## Good to know

- This is the setting in the cloud. It does not prove that the device applied it or will update.
- The outer `source` is the last level that changed the section (`default`, `organization`, `project`, `end_user` or `device`), not the origin of each field.
- A missing or unknown value is an error. The script does not guess a default.
- The reads are separate, not a snapshot.
- 30 seconds in total, 1 MiB per response, no retries. Keep the key on the server.

**Tested:** CI runs a syntax check only. Not run against the live API.
