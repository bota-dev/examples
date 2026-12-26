# Search transcript excerpts (Node.js)

Search one end user's transcripts and print matching excerpts with timestamps, so you can quote them or jump to that point in the audio. See [Search Recordings](https://docs.bota.dev/api-reference/recordings/search). Copy [`index.mjs`](index.mjs).

## Run

You need Node.js 22.23.2 or newer, a project API key with `recordings:read`, and recordings with completed transcriptions that are indexed for search.

```sh
cd api/search-transcripts-node
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
# edit .env
npm start
```

| Setting | Meaning |
| --- | --- |
| `BOTA_API_BASE_URL` | API URL ending in `/v1`, for example `https://api.bota.dev/v1`. HTTP is allowed only for localhost. |
| `BOTA_API_KEY` | Project API key. Keep it on the server. |
| `BOTA_END_USER_ID` | End user to search (`eu_...`). |
| `BOTA_QUERY` | Search text, 1 to 1000 characters. |
| `BOTA_LIMIT` | Optional. 1 to 50 results, default 8. |
| `BOTA_RECORDING_IDS` | Optional. Up to 500 comma-separated `rec_...` IDs to search only these. |

## Result

`{"results": [...]}`. Each result has `chunk_id`, `recording_id`, `transcription_id`, `chunk_text`, `speaker`, `start_ms`, `end_ms`, `recorded_at` and `score`. The script first checks that every recording belongs to the end user. The exit code is 0 on success, even with no results, and 1 on failure.

## Good to know

- Each search can cost money, because your query goes to the project's embedding provider. This is also true after a timeout or a failed check. The script does not retry.
- Empty results can mean that indexing is not finished or is turned off (`processing.auto_embedding.enabled`). The script does not start indexing.
- The query and the excerpts can contain private data. Protect any saved output.
- In your app, take the end user ID from your own authentication, not from the client.
- One 30-second limit covers all requests. A response over 1 MiB fails.

**Tested:** offline tests with `npm test`. One live run returned one excerpt for a test recording; search quality was not measured.
