# Read a device's upload settings (Node.js)

Print the upload settings the cloud resolves for one bound device, such as streaming, roaming and off-peak hours. Use it to debug why a device should or should not upload. See [hierarchical configuration](https://docs.bota.dev/guides/hierarchical-config). Copy [`index.mjs`](index.mjs).

## Run

You need Node.js 22.23.2 or newer, a project API key (`sk_test_*`, `sk_live_*`, or `rk_*` with `devices:read` and `config:read`), and a device bound to the end user you set.

```sh
cd api/upload-config-node
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
# edit .env
npm start
```

| Setting | Meaning |
| --- | --- |
| `BOTA_API_BASE_URL` | Your trusted HTTPS API URL ending in `/v1`. |
| `BOTA_API_KEY` | Project API key. Keep it on the server. |
| `BOTA_PROJECT_ID` | Expected project (`proj_...`). |
| `BOTA_END_USER_ID` | Owner of the device (`eu_...`). |
| `BOTA_DEVICE_ID` | The device (`dev_...`). |

## Result

JSON with `device_id`, `selected_upload` and `source` (`default`, `organization`, `project`, `end_user` or `device`). `selected_upload` holds `streaming_enabled`, `streaming_chunk_kb`, `streaming_flush_interval_seconds`, `daily_data_limit_mb`, `allow_roaming`, `pause_on_low_battery` and `off_peak_hours`. On any error it prints a message, no settings, and exits with code 1.

## Good to know

- These are cloud settings, not proof of what the device does. Released compatibility firmware uses a 512 KB chunk target and does not enforce the data limit, roaming, low battery or off-peak settings.
- `daily_data_limit_mb` is combined by the smallest number, starting from a default of 500. A `0` (documented as unlimited) can win over a higher limit.
- `source` is the last level that overrode the section, not the origin of each value.
- The device and settings are read separately, so they can change in between.
- In your backend, check the caller and choose the allowed device yourself. The URL you set receives your key.

**Tested:** install and syntax check only. Not run against the live API or a device.
