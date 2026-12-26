# Read a bounded end-user directory with Node.js

List the end users of your project with their IDs and your external IDs. Use it to match your users to Bota end users. It pages through [list end users](https://docs.bota.dev/api-reference/end-users/list) with [cursor pagination](https://docs.bota.dev/api-reference/pagination). It only reads. Copy `index.mjs`.

## Run

You need Node.js 22.23.2 or newer and a server-side API key with `end_users:read`.

```sh
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
# Fill in .env
npm start
```

| Setting | Value |
| --- | --- |
| `BOTA_API_ORIGIN` | Optional, default `https://api.bota.dev`. No `/v1` and no path. HTTPS, or HTTP on localhost. |
| `BOTA_API_KEY` | Project key with `end_users:read`. |
| `BOTA_PROJECT_ID` | Expected project (`proj_...`). Compared with `project_id` when returned. |
| `BOTA_LIMIT` | Optional. Page size, 1 to 100, default 20. |
| `BOTA_MAX_PAGES` | Optional. 1 to 50, default 5. |

## Result

```json
{
  "end_users": [
    {
      "id": "eu_example",
      "external_id": "application-user-example",
      "created_at": "2026-10-08T12:00:00.000Z"
    }
  ],
  "pages": 1,
  "traversal_ended": true,
  "stopped_reason": "observed_end"
}
```

Exit code `0` means the last page was reached. Exit code `2` means the page limit stopped it (`page_limit`). Exit code `1` is an error with no list.

## Good to know

- With the defaults you get at most 100 end users.
- External IDs are private data. Do not commit or log the output. Names, emails and metadata are not printed.
- Users can change while you page, so the list is not a snapshot. There is no saved cursor; a new run starts from the beginning.
- To find one user by external ID, see [create end user](../create-end-user-node/README.md).
- 10 seconds per request, 60 seconds in total, 2 MiB per page, no retries.

**Tested:** CI runs install and a syntax check only. Not run against the live API.
