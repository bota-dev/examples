# Download original recording bytes (Python)

Downloads the original stored file of one recording to a new private file. It checks the owner before and after the download. See [Get Recording](https://docs.bota.dev/api-reference/recordings/get) and [Download URL](https://docs.bota.dev/api-reference/uploads/download-url). Copy [`main.py`](main.py).

## Run

You need Python 3.12 or newer, a server-side project key with `recordings:read`, and a recording of the configured end user with status `uploaded`, `processing` or `completed`. There is nothing to install.

Create a private output folder (`mkdir -m 700 downloads`; on Windows, set a private ACL). Set the variables in your shell or secret manager (the script does not load `.env` files), then run:

```sh
python3 main.py    # Windows: py -3.12 main.py
```

| Variable | Meaning |
| --- | --- |
| `BOTA_API_BASE_URL` | HTTPS URL ending in `/v1`. |
| `BOTA_API_KEY` | `sk_test_*`, `sk_live_*` or `rk_*` project key. |
| `BOTA_PROJECT_ID` | Expected `proj_*` ID. |
| `BOTA_END_USER_ID` | Owner of the recording, `eu_*`. |
| `BOTA_RECORDING_ID` | The recording, `rec_*`. |
| `BOTA_STORAGE_HOST_ALLOWLIST` | Comma-separated storage host names (up to 16), from your operator. No wildcards or ports. |
| `OUTPUT_PATH` | New file in the private folder, for example `downloads/recording.bin`. |
| `EXPECTED_SHA256` | Optional hash of the original bytes, from a source you trust. |

## Result

It saves the file and prints `Downloaded original stored bytes to OUTPUT_PATH.` On error it exits with 1.

## Good to know

- The file can be an encrypted container, not playable audio.
- Do not fill the host list from the returned URL.
- Without `EXPECTED_SHA256`, the content is not verified. Never delete the device copy because this download worked.
- Recordings can contain personal data. Use ones you have consent for, and protect the file and your key.
- An existing file is never overwritten. The disk must support hard links.
- A crash can leave a `.partial` file, and a cleanup error can come after the file was saved. Check the folder before you retry.
- Limits: 25 MiB and 120 seconds. No retry or resume.

**Tested:** syntax check only. No automated tests. Not run against the live API.
