# List device command history (Python)

Print the recent commands of one device with their status and timestamps. Use it to see what happened to a command. It checks the owner with [get device](https://docs.bota.dev/api-reference/devices/get), then calls [list commands](https://docs.bota.dev/api-reference/devices/list-commands). It only reads. Copy `main.py`.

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
| `BOTA_LIMIT` | Optional. Newest commands to read, 1 to 100, default 20. |

## Result

It prints JSON with `data`, `requested_limit`, `at_limit`, `pagination_supported: false` and `history_complete: false`. Each command has `id`, `device_id`, `type`, `status`, `created_at`, `expires_at`, `delivered_at`, `executed_at`, `has_result` and `has_error`.

## Good to know

- This is one list of the newest commands, not the full history.
- `delivered` does not prove that the device received the command. `executed` is what the backend recorded; check the device if it matters.
- Do not send a command again only because of its status. This matters most for `factory_reset`, which erases the device.
- Older commands may come from an earlier binding or owner of the device.
- Result and error content is not printed.
- 30 seconds in total, 1 MiB per response, no retries.

**Tested:** CI runs a syntax check only. Not run against the live API.
