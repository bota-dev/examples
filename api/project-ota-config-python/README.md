# Read project OTA configuration (Python)

Print the project's firmware auto-update setting. It makes one `GET /v1/config/ota` call (see [OpenAPI](https://docs.bota.dev/api-reference/openapi.json), [hierarchical config](https://docs.bota.dev/guides/hierarchical-config) and [firmware updates](https://docs.bota.dev/guides/firmware-updates)) and only reads. Copy `main.py`.

## Run

You need Python 3.12 or newer (no packages) and a server-side API key with `config:read`. The script does **not** load `.env` files.

```sh
export BOTA_API_BASE_URL='https://api.bota.dev/v1'
export BOTA_API_KEY='YOUR_SERVER_KEY'
export BOTA_PROJECT_ID='proj_...'
python3 main.py
```

On PowerShell, use `$env:NAME='value'` and `python main.py`.

| Setting | Value |
| --- | --- |
| `BOTA_API_BASE_URL` | API address ending in `/v1`. HTTPS only. |
| `BOTA_API_KEY` | Project key with `config:read`. |
| `BOTA_PROJECT_ID` | Expected project (`proj_...`). |

## Result

```json
{
  "selected_ota": {
    "auto_update": {"enabled": true},
    "source": "service"
  },
  "source": "project"
}
```

`selected_ota.source` is `legacy` or `service`. The outer `source` is the level that last changed the section.

## Good to know

- An end user or device can override this. It does not show what one device uses.
- `enabled: true` does not prove that a release is published or that a device will update.
- A missing or unknown value is an error. The script does not guess a default.
- If the response names no project, only your API key decides which project is read. Check the key.
- 30 seconds in total, 1 MiB response limit, no retries.

**Tested:** CI runs a syntax check only. Not run against the live API.
