# List selected OTA history metadata (Python)

Show the recent firmware update assignments of one device. It checks the owner with [get device](https://docs.bota.dev/api-reference/devices/get), then calls [OTA history](https://docs.bota.dev/api-reference/firmware/ota-history). It only reads. Copy `main.py`.

This is a tool for operators. **Do not use it as an end-user history view** (see Good to know).

## Run

You need Python 3.12 or newer (no packages), a server-side API key with `devices:read`, and a device bound to the end user. The script does **not** load `.env` files.

```sh
export BOTA_API_BASE_URL='https://api.bota.dev/v1'
export BOTA_API_KEY='YOUR_SERVER_KEY'
export BOTA_PROJECT_ID='proj_...'
export BOTA_END_USER_ID='eu_...'
export BOTA_DEVICE_ID='dev_...'
export BOTA_OTA_ASSIGNED_NOT_BEFORE='2026-10-08T00:00:00Z'   # your own cutoff
python3 main.py
```

On PowerShell, use `$env:NAME='value'` and `python main.py`.

| Setting | Value |
| --- | --- |
| `BOTA_API_BASE_URL` | API address ending in `/v1`. HTTPS, or HTTP on localhost only. |
| `BOTA_API_KEY` | Project key with `devices:read`. |
| `BOTA_PROJECT_ID` | Expected project (`proj_...`). |
| `BOTA_END_USER_ID` | End user the device is bound to. |
| `BOTA_DEVICE_ID` | Cloud device ID (`dev_...`). |
| `BOTA_OTA_HISTORY_LIMIT` | Optional. 1 to 100, default 10. |
| `BOTA_OTA_ASSIGNED_NOT_BEFORE` | Required. ISO time with time zone. Older assignments are hidden. |

## Result

It prints JSON with `data`, `assigned_not_before`, `requested_limit`, `history_complete: false`, `historical_owner_verified: false` and a few other labels. Each row has `id`, `device_id`, `firmware_release_id`, `status`, `assigned_at`, `delivered_at` and `applied_at`, newest first.

## Good to know

- **The history can contain assignments from an earlier owner or project of the device.** Rows do not say who owned it. The cutoff time is only your own filter, not proof.
- The cutoff is applied after the newest rows are read, so the output can have fewer rows than the limit.
- Error messages are not printed, because they can hold sensitive details.
- `applied` is what the backend recorded, not a check of the device.
- 30 seconds in total, 1 MiB per response, no retries.

**Tested:** CI runs a syntax check only. Not run against the live API.
