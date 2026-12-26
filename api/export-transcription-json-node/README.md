# Export completed transcription JSON (Node.js)

Saves the full text and segments of one completed transcription to a private JSON file. It only reads. See [Get Transcription](https://docs.bota.dev/api-reference/ai/transcriptions/get). Copy [`index.mjs`](index.mjs).

## Run

You need Node.js 22.23.2 or newer and a server-side project key with `recordings:read` and `transcriptions:read`.

```sh
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
mkdir -m 700 private-export   # Windows: create it and set a private ACL
npm start
```

| Variable | Meaning |
| --- | --- |
| `BOTA_API_BASE_URL` | HTTPS URL ending in `/v1`. |
| `BOTA_API_KEY` | Secret or restricted project key. |
| `BOTA_PROJECT_ID` | Expected `proj_` ID. |
| `BOTA_END_USER_ID` | Owner of the recording, `eu_`. |
| `BOTA_RECORDING_ID` | Source recording, `rec_`. |
| `BOTA_TRANSCRIPTION_ID` | Completed transcription of it, `txn_`. |
| `OUTPUT_PATH` | New `.json` file, for example `private-export/transcription.json`. |

## Result

```json
{
  "id": "txn_example",
  "recording_id": "rec_example",
  "status": "completed",
  "full_text": "Hello.",
  "segments": [
    { "start": 0, "end": 0.75, "text": "Hello.", "speaker": "SPEAKER_0" }
  ]
}
```

Times are in seconds. `segments` can be `null`. The script prints `Exported completed transcription JSON.`

## Good to know

- Transcript text and speaker labels are private data. Use recordings you have consent for, and do not commit `.env` or the export. A speaker label does not identify a person.
- Segments can overlap or be out of order; they are kept as received.
- An existing file is never overwritten. The disk must support hard links.
- A crash can leave a `.partial` file, and a cleanup error can come after the file was saved. Check the folder before you retry.
- Limits: 5,000 segments, 500,000 characters of full text, 30 seconds. No retry.

**Tested:** install and syntax check only. No automated tests. Not run against the live API.
