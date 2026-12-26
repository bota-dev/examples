# Read a device's upload-security policy (Python)

Print the encrypted upload policy the cloud resolves for one bound device: `legacy_allowed`, `v2_preferred` or `v2_required`. See [hierarchical configuration](https://docs.bota.dev/guides/hierarchical-config) and [Encrypted Upload v2](https://docs.bota.dev/api-reference/uploads/encrypted-v2). Copy [`main.py`](main.py).

## Run

You need Python 3.12 or newer (no packages), a project API key (`sk_test_*`, `sk_live_*`, or `rk_*` with `devices:read` and `config:read`), and a device bound to the end user you set. The script does not load `.env` files.

```sh
cd api/upload-security-config-python
export BOTA_API_BASE_URL=https://api.bota.dev/v1
export BOTA_API_KEY=sk_test_...   # your key
export BOTA_PROJECT_ID=proj_...
export BOTA_END_USER_ID=eu_...
export BOTA_DEVICE_ID=dev_...
python3 main.py
```

In PowerShell, set the variables with `$env:NAME`.

| Setting | Meaning |
| --- | --- |
| `BOTA_API_BASE_URL` | Your trusted HTTPS API URL ending in `/v1`. |
| `BOTA_API_KEY` | Project API key. Keep it on the server. |
| `BOTA_PROJECT_ID` | Expected project. |
| `BOTA_END_USER_ID` | Owner of the device. |
| `BOTA_DEVICE_ID` | The device. |

## Result

JSON with `device_id`, `selected_upload_security.encrypted_upload_policy`, `source` (`default`, `organization`, `project` or `device`) and several `false` markers that show what was not checked. On any error it prints a message, no policy, and exits with code 1.

## Good to know

- The policy is only a setting. It does not prove that a recording is encrypted or that the device enforces it. It never allows you to delete a recording from a device.
- If the read fails, do not fall back to a weaker policy or a guessed default.
- A lower level cannot make the policy weaker than a higher level. `source` can name a level that did not supply the final value.
- The device and policy are read separately, so they can change in between.
- In your backend, check the caller and choose the allowed device yourself. The URL you set receives your key.
- The time limit is 30 seconds, but DNS lookup can take longer.

**Tested:** syntax check only. Not run against the live API or a device.
