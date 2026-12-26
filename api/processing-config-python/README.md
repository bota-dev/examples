# Read processing configuration (Python)

Print which automatic processing is turned on for one device after [hierarchical config](https://docs.bota.dev/guides/hierarchical-config). It uses get device, then `GET /v1/devices/{id}/config/processing` (see [OpenAPI](https://docs.bota.dev/api-reference/openapi.json) and [auto processing](https://docs.bota.dev/guides/auto-processing)). It only reads. Copy `main.py`.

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
| `BOTA_API_BASE_URL` | API address ending in `/v1`. HTTPS, or HTTP on localhost only. |
| `BOTA_API_KEY` | Project key with both read scopes. |
| `BOTA_PROJECT_ID` | Expected project (`proj_...`). |
| `BOTA_END_USER_ID` | End user the device is bound to. |
| `BOTA_DEVICE_ID` | Cloud device ID (`dev_...`). |

## Result

It prints JSON with `selected_processing` for `auto_transcription`, `auto_summary`, `auto_embedding` and `auto_enhancement`: `enabled`, plus `provider` and summary `template` where present. Custom template names are not printed. `source` is the last level that changed the section.

## Good to know

- Enabled settings can cause processing **cost** for new recordings. This script only reads them.
- It does not prove that any job ran, or that the device applied the setting.
- An unsupported provider or a missing `enabled` value is an error.
- The reads are separate, not a snapshot.
- 30 seconds in total, 1 MiB per response, no retries. Keep the key on the server.

**Tested:** CI runs a syntax check only. Not run against the live API.
