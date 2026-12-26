# List recording metadata with Node.js

List the recordings in your project, or of one end user, with status and duration. It pages through [list recordings](https://docs.bota.dev/api-reference/recordings/list) with [cursor pagination](https://docs.bota.dev/api-reference/pagination) and only reads. Copy `index.mjs`.

## Run

You need Node.js 22.23.2 or newer and a server-side API key with `recordings:read`.

```sh
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
# Fill in .env
npm start
```

| Setting | Value |
| --- | --- |
| `BOTA_API_BASE_URL` | API address ending in `/v1`. HTTPS, or HTTP on localhost. The example file points to production. |
| `BOTA_API_KEY` | Project key with `recordings:read`. |
| `BOTA_END_USER_ID` | Optional. **Blank lists all recordings of the project.** |
| `BOTA_LIMIT` | Optional. Page size, 1 to 100, default 20. |
| `BOTA_MAX_PAGES` | Optional. 1 to 50, default 5. |

## Result

```json
{
  "recordings": [
    {
      "id": "rec_example",
      "status": "uploaded",
      "duration_seconds": 12,
      "recorded_at": null,
      "created_at": "2026-10-01T12:00:00.000Z"
    }
  ],
  "pages": 1,
  "complete": true,
  "stopped_reason": "end_of_list"
}
```

Exit code `0` means the end of the list was reached. Exit code `2` means the page limit stopped it (`complete: false`). Exit code `1` is an error with no list.

## Good to know

- With the defaults you get at most 100 recordings.
- The status `uploaded` or `completed` does not prove that a transcription or summary is ready.
- The list is not a snapshot; recordings can change while you page. There is no saved cursor.
- The output may be private data. Do not commit or log it. In a multi-user app, set the end user from the signed-in user.
- 10 seconds per request, 60 seconds in total, 2 MiB per page, no retries. On HTTP 429, wait before you run again.

**Tested:** CI runs a syntax check and tests with a fake API. The listing was also run against a live test project.
