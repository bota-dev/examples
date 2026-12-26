# Upload and transcribe (Node.js)

Upload a local audio file, wait until the server has verified it, transcribe it and print the text. No device is needed. See [Create Recording](https://docs.bota.dev/api-reference/recordings/create), [Complete Upload](https://docs.bota.dev/api-reference/uploads/complete) and [Create Transcription](https://docs.bota.dev/api-reference/ai/transcriptions/create). Copy [`index.mjs`](index.mjs).

## Run

You need Node.js 22.23.2 or newer, a test project, an existing end user in it, and a project API key with `recordings:write`, `transcriptions:write` and `transcriptions:read`. Turn off automatic transcription for that end user ([auto-processing](https://docs.bota.dev/guides/auto-processing)); the script does not check it.

```sh
cd api/upload-and-transcribe-node
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
# edit .env
npm run --silent start -- ./sample.wav > transcript.json
```

| Setting | Meaning |
| --- | --- |
| `BOTA_API_BASE_URL` | API URL ending in `/v1`. `https://api.bota.dev/v1` is production. |
| `BOTA_API_KEY` | Project API key. Keep it on the server. |
| `BOTA_END_USER_ID` | Existing test end user (`eu_...`). |

Audio: WAV, MP3, M4A, OGG, Opus, FLAC, WebM or AAC, at most 25 MiB (this example's limit).

## Result

`{"recording_id": "rec_...", "transcription_id": "txn_...", "text": "..."}`. Progress and IDs go to stderr. A failure exits with a non-zero code. Your audio file is not changed.

## Good to know

- Each run creates a new recording and a new transcription, and can cost money. There is no resume. Before you run again, check what already exists. The recording is named `API upload example <time>`.
- A timeout or lost response does not mean nothing happened. If only polling timed out, the job may still run: read the same `txn_...`.
- Do not skip the hash check after a failed verification. Upload the whole file again with a new upload URL.
- `transcript.json` contains the transcript. Keep it private.
- Nothing is deleted. Remove test recordings yourself ([Delete Recording](https://docs.bota.dev/api-reference/recordings/delete)).

## How it works

1. Hash the file (SHA-256).
2. Create the recording, get an upload URL, PUT the file to storage (without your API key).
3. Call upload-complete with the hash. It retries only on HTTP 425.
4. Create one transcription and poll it. Each polling stage stops after 5 minutes.

**Tested:** offline tests with `npm test`. One live run with a short synthetic WAV file passed; other formats were not run live.
