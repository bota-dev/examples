# Rename one device (Python)

Change the cloud `name` of one bound device. A local journal stops a retry from sending it twice. See [Update Device](https://docs.bota.dev/api-reference/devices/update) and [Get Device](https://docs.bota.dev/api-reference/devices/get). Copy [`main.py`](main.py).

## Run

You need Python 3.12 or newer, a project API key with `devices:read` and `devices:write` ([authentication](https://docs.bota.dev/authentication)), and a device that is `bound` to the end user you set. No packages to install. The script does not load `.env` files.

```sh
cd api/rename-device-python
mkdir -m 700 .state
printf '%s' 'Front desk pin' > .state/name.txt
chmod 600 .state/name.txt
export BOTA_API_BASE_URL=https://api.bota.dev/v1
export BOTA_API_KEY=sk_test_...   # your key
export BOTA_PROJECT_ID=proj_...
export BOTA_END_USER_ID=eu_...
export BOTA_DEVICE_ID=dev_...
export BOTA_NAME_FILE="$PWD/.state/name.txt"
python3 main.py
```

On Windows, set the variables with `$env:NAME` and restrict the folder with ACLs.

| Setting | Meaning |
| --- | --- |
| `BOTA_API_BASE_URL` | Trusted HTTPS URL ending in `/v1`. |
| `BOTA_API_KEY` | Project secret or restricted key. Keep it on the server. |
| `BOTA_PROJECT_ID` | Expected project. |
| `BOTA_END_USER_ID` | Owner of the device. |
| `BOTA_DEVICE_ID` | Cloud device ID (`dev_...`). |
| `BOTA_NAME_FILE` | Private file with the new name. Default `name.txt`. |
| `BOTA_JOURNAL_PATH` | Private SQLite file. Default `.state/rename.sqlite`. Its folder must exist. |

## Result

It prints JSON with `device_id`, `validated_patch_acknowledgment`, `observed_name_matches`, `binding_generation_observed`, `atomic_ownership_check: false` and `physical_name_verified: false`. Exit codes: 0 accepted and matching, 2 uncertain or different, 1 error.

## Good to know

- The file content is used exactly. A trailing newline becomes part of the name. An empty file clears the name. The limit is 128 characters. Do not put private data in a name.
- A journal allows one attempt. If a run fails after the journal is created, even before the change is sent, later runs only read.
- After an unclear failure, keep the journal and the name file, and check the device yourself. Do not delete the journal to force a retry.
- The API cannot update a name only if the owner is unchanged. An unbind, reset or rebind at the same moment can still receive your change. Do not use this where that must be impossible.
- This changes cloud data only. It does not show that the physical device uses the name.

**Tested:** syntax check only. Not run against the live API.
