# Read a recording's transcription directory with Node.js

List the transcriptions of one recording: ID, status, language and timestamps, without text. It checks the owner with [get recording](https://docs.bota.dev/api-reference/recordings/get), then pages through the transcriptions list (`GET /v1/transcriptions?recording_id=...`, see [pagination](https://docs.bota.dev/api-reference/pagination)). It only reads. Copy `index.mjs`.

## Run

You need Node.js 22.23.2 or newer and a server-side API key with `recordings:read` and `transcriptions:read`.

```sh
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
# Fill in .env
npm start
```

| Setting | Value |
| --- | --- |
| `BOTA_API_BASE_URL` | API address ending in `/v1`. HTTPS only. |
| `BOTA_API_KEY` | Project key with both read scopes. |
| `BOTA_PROJECT_ID` | Expected project (`proj_...`). |
| `BOTA_END_USER_ID` | End user who must own the recording. |
| `BOTA_RECORDING_ID` | Recording to list. |
| `BOTA_LIMIT` | Optional. Page size, 1 to 20, default 20. |
| `BOTA_MAX_PAGES` | Optional. 1 to 10, default 5. |

## Result

It prints JSON with `recording_id`, `transcriptions`, `pages`, `complete`, `stopped_reason` and `snapshot: false`. Each item has `id`, `recording_id`, `status`, `language`, `provider` (only for known providers) and timestamps.

Exit code `0` means the end of the list was reached. Exit code `2` means the page limit stopped it. Exit code `1` is an error with no list.

## Good to know

- Use this before you create a new transcription, to avoid a duplicate job and its cost. Check `complete` first.
- To read the text, use [get transcription](https://docs.bota.dev/api-reference/ai/transcriptions/get).
- The list is not a snapshot; statuses can change.
- With the defaults you get at most 100 transcriptions.
- 10 seconds per request, 60 seconds in total, 1 MiB per response, no retries.
- The output contains private IDs. Keep the key on the server.

**Tested:** CI runs install and a syntax check only. Not run against the live API.
