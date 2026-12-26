# Download a declared firmware BIN image (Python)

Downloads the `.bin` image of one firmware release to a new private file, and checks its size and SHA-256 against what the API declares. Use it to inspect an image. It does not install anything. It uses [get release](https://docs.bota.dev/api-reference/firmware/get) and [download URL](https://docs.bota.dev/api-reference/firmware/download-url). Copy [`main.py`](main.py).

## Run

You need Python 3.12 or newer, a server-side project key with `devices:read`, a device bound to the configured end user, and a released firmware ID for that device. There is nothing to install.

The output folder must exist and be private (`mkdir -m 700 exports`). On Linux and macOS, no parent folder may be a symlink or writable by other users. On Windows, set private ACLs yourself. Set the variables in your shell or secret manager (the script does not load `.env` files), then run:

```sh
python3 main.py    # Windows: py -3.12 main.py
```

| Variable | Meaning |
| --- | --- |
| `BOTA_API_BASE_URL` | HTTPS URL on port 443, ending in `/v1`. |
| `BOTA_API_KEY` | `sk_test_*`, `sk_live_*` or `rk_*` project key. |
| `BOTA_PROJECT_ID` | Expected `proj_` ID. |
| `BOTA_END_USER_ID` | Owner of the device, `eu_`. |
| `BOTA_DEVICE_ID` | Bound device, `dev_`. |
| `BOTA_FIRMWARE_RELEASE_ID` | The release, `fw_`. There is no "latest" choice. |
| `BOTA_STORAGE_HOST_ALLOWLIST` | Comma-separated storage host names (up to 16), from your operator. No wildcards or ports. |
| `OUTPUT_PATH` | New file ending in `.bin`. |

## Result

It saves the image and prints the release ID, version, declared hash and size, and flags such as `matches_api_declared_bytes: true` and `installed: false`.

## Good to know

- A matching hash is not a signature check. The same API gives the hash and the URL. It does not show that the image fits the device. Do not install it on this result alone.
- Do not copy the allowed storage host from the returned URL, and do not log signed URLs or keys.
- An existing file is never overwritten. The disk must support hard links.
- A crash can leave a hidden `.partial` file. Check the folder before you retry.
- The image limit is 64 MiB and the whole run has 90 seconds. There is no retry or resume.
- The checks are separate reads. The owner or release can change right after them.

**Tested:** syntax check only. No automated tests. Not run against the live API or a device.
