# Export transcription segments as NDJSON (Node.js)

Saves the timed segments of one completed transcription as a private NDJSON file, one JSON object per line. It only reads. See [Get Transcription](https://docs.bota.dev/api-reference/ai/transcriptions/get). Copy [`index.mjs`](index.mjs).

## Run

You need Node.js 22.23.2 or newer, a server-side project key with `recordings:read` and `transcriptions:read`, and a completed transcription with segments.

```sh
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
mkdir -m 700 private-export
npm start
```

On Linux and macOS, each parent folder must belong to you or root, must not be writable by others and must not be a symlink (so not under `/tmp`). On Windows, set private ACLs yourself.

| Variable | Meaning |
| --- | --- |
| `BOTA_API_BASE_URL` | HTTPS URL ending in `/v1`. |
| `BOTA_API_KEY` | Secret or restricted project key. |
| `BOTA_PROJECT_ID` | Expected `proj_` ID. |
| `BOTA_END_USER_ID` | Owner of the recording, `eu_`. |
| `BOTA_RECORDING_ID` | Source recording, `rec_`. |
| `BOTA_TRANSCRIPTION_ID` | Completed transcription of it, `txn_`. |
| `OUTPUT_PATH` | New `.ndjson` file in the private folder. |

## Result

Each line has `index` (from 1), `start`, `end` (seconds), `text`, and `speaker` if the API gave one. The script prints `segment_count` and a few status flags.

## Good to know

- The transcript is private data. Use recordings you have consent for, and protect the file and your key.
- No segments gives an empty file. A missing segment list is an error; `full_text` is not used.
- This is a local file format, not an upload format for Bota.
- An existing file is never overwritten. The disk must support hard links.
- A crash can leave a `.partial` file, and a cleanup error can come after the file was saved. Check the folder before you retry.
- Limits: 20,000 segments, 4 MiB of text, an 8 MiB file, 60 seconds. No retry.

**Tested:** install and syntax check only. No automated tests. Not run against the live API.
