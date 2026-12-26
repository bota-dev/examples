# Inspect recording integrity metadata with Python

Show what the API reports about one recording: its status, whether it has a SHA-256, and when that hash was verified. It uses [get recording](https://docs.bota.dev/api-reference/recordings/get), and [get device](https://docs.bota.dev/api-reference/devices/get) for device recordings. It only reads. The hash comes from [complete upload](https://docs.bota.dev/api-reference/uploads/complete). Copy `main.py`.

## Run

You need Python 3.12 or newer (no packages), a server-side API key that may read the recording (and the device, for device recordings; see [authentication](https://docs.bota.dev/authentication)), and an existing recording. The script does **not** load `.env` files.

```sh
export BOTA_API_BASE_URL='https://api.bota.dev/v1'
export BOTA_API_KEY='YOUR_SERVER_KEY'
export BOTA_PROJECT_ID='proj_...'
export BOTA_END_USER_ID='eu_...'
export BOTA_RECORDING_ID='rec_...'
export BOTA_RECORDING_SOURCE='api'   # or 'device'
# export BOTA_DEVICE_ID='dev_...'    # only for 'device'
python3 main.py
```

On PowerShell, use `$env:NAME='value'` and `python main.py`.

| Setting | Value |
| --- | --- |
| `BOTA_API_BASE_URL` | API address ending in `/v1`. HTTPS only. |
| `BOTA_API_KEY` | Server-side project key. |
| `BOTA_PROJECT_ID` | Expected project (`proj_...`). |
| `BOTA_END_USER_ID` | End user who must own the recording and the device. |
| `BOTA_RECORDING_ID` | Recording to read. |
| `BOTA_RECORDING_SOURCE` | `api` (uploaded through the API) or `device`. |
| `BOTA_DEVICE_ID` | Required for `device`: the device (`dev_...`), currently bound to this end user. Leave empty for `api`. |

## Result

It prints JSON with `id`, `end_user_id`, `device_id`, `source`, `status`, `hash_present`, `reported_hash_verification_at`, and fields that are always `false` to show what was not checked, for example `independent_bytes_verified` and `device_cleanup_authorized`. The hash itself is not printed.

## Good to know

- This is a report of backend metadata. It does not download the audio, hash it, or check that it plays.
- **Do not delete audio from a device or anywhere else because of this output.**
- A verification time can be `null`. It fails if the recording has no integrity fields, or if anything changes between the two reads.
- 10 seconds per request, 45 seconds in total, 1 MiB per response, no retries.
- The output contains user and device IDs. Treat it as private.

**Tested:** CI runs a syntax check only. Not run against the live API.
