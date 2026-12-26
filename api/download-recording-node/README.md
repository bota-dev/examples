# Download one recording with Node.js

Downloads the original stored file of one recording to a new local file, using a short-lived URL. See [Get Recording](https://docs.bota.dev/api-reference/recordings/get) and [Download URL](https://docs.bota.dev/api-reference/uploads/download-url). Copy [`index.mjs`](index.mjs).

## Run

You need Node.js 22.23.2 or newer, a server-side project key with `recordings:read`, and a recording with status `uploaded`, `processing` or `completed`.

```sh
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
npm run --silent start
```

| Variable | Meaning |
| --- | --- |
| `BOTA_API_BASE_URL` | HTTPS URL ending in `/v1`. |
| `BOTA_API_KEY` | Secret or restricted project key. |
| `BOTA_PROJECT_ID` | Expected project ID of the recording. |
| `BOTA_RECORDING_ID` | The recording, `rec_*`. |
| `BOTA_END_USER_ID` | Optional owner check, `eu_*`. Empty accepts any recording in the project. |
| `OUTPUT_PATH` | New file in an existing folder, for example `./recording.bin`. |
| `EXPECTED_SHA256` | Optional hash of the original bytes, from a source you trust. |

## Result

```json
{
  "recording_id": "rec_example",
  "bytes_written": 1234,
  "sha256": "<64 hexadecimal characters>",
  "expected_sha256_matched": null
}
```

`expected_sha256_matched` is `true` when your hash matched, and `null` when you gave none. On error the script exits with 1.

## Good to know

- The file is the stored object, unchanged. It can be an encrypted container, not playable audio.
- Without `EXPECTED_SHA256`, the hash only describes what you received. The API gives no checksum.
- Never delete the recording on the device because this download worked.
- Recordings can contain personal data. Use ones you have consent for, and protect the file. On Windows, set the folder's ACL. `.gitignore` covers `.bin` files, not other names.
- An existing file is never overwritten. The disk must support hard links.
- A killed process can leave a hidden `.partial` file.
- Limits: 25 MiB, 10 seconds per API request, 120 seconds in total. No retry or resume.

**Tested:** offline automated tests with synthetic data, and one live download of a test recording. Not tried with a device.
