# List selected firmware metadata (Python)

List the published firmware releases that the API offers for one device. It checks the owner with [get device](https://docs.bota.dev/api-reference/devices/get), then calls [list firmware releases](https://docs.bota.dev/api-reference/firmware/list). It only reads; no firmware is downloaded or installed. Copy `main.py`.

## Run

You need Python 3.12 or newer (no packages), a server-side API key with `devices:read`, and a device bound to the end user. The script does **not** load `.env` files.

```sh
export BOTA_API_BASE_URL='https://api.bota.dev/v1'
export BOTA_API_KEY='YOUR_SERVER_KEY'
export BOTA_END_USER_ID='eu_...'
export BOTA_DEVICE_ID='dev_...'
python3 main.py
```

On PowerShell, use `$env:NAME='value'` and `python main.py`.

| Setting | Value |
| --- | --- |
| `BOTA_API_BASE_URL` | API address ending in `/v1`. HTTPS, or HTTP on localhost only. |
| `BOTA_API_KEY` | Project key with `devices:read`. |
| `BOTA_END_USER_ID` | End user the device is bound to. |
| `BOTA_DEVICE_ID` | Cloud device ID (`dev_...`), not the serial number. |

## Result

It prints JSON with `data`, `metadata_only: true`, `pagination_supported: false` and `list_complete: false`. Each release has `id`, `version`, `is_released`, `created_at`, `updated_at`, and `release_sequence` with `allow_downgrade` when the API returns them.

## Good to know

- The script does not choose a "latest" or recommended release. It keeps the API order.
- A release in this list is not proof that you should install it.
- The list may be incomplete. More than 100 releases or a response over 1 MiB is an error.
- The script does not check the model of each release itself; it relies on the API's filter by device.
- 30 seconds in total, no retries. Keep the key on the server.

**Tested:** CI runs a syntax check only. Not run against the live API.
