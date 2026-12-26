# Read project connection configuration (Node.js)

Print the project's connection settings: which networks are on, the upload order, and idle timeouts. It makes one `GET /v1/config/connection` call (see [hierarchical config](https://docs.bota.dev/guides/hierarchical-config) and [OpenAPI](https://docs.bota.dev/api-reference/openapi.json)) and only reads. Copy `index.mjs`.

## Run

You need Node.js 22.23.2 or newer and a server-side API key with `config:read`.

```sh
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
# Fill in .env
npm start
```

| Setting | Value |
| --- | --- |
| `BOTA_API_BASE_URL` | API address ending in `/v1`. HTTPS only. |
| `BOTA_API_KEY` | Project key with `config:read`. |
| `BOTA_PROJECT_ID` | Expected project (`proj_...`). |

## Result

It prints JSON with `selected_connection`:

- `enabled_connections` and `heartbeat_enabled_connections` (`wifi`, `cellular`)
- `upload_network_preference` (`wifi`, `ble`, `cellular`, in order)
- `power_management` (`wifi_idle_timeout_seconds`, `cellular_idle_timeout_seconds`)

It also prints `source` (`default`, `organization` or `project`) and labels that say what was not checked.

## Good to know

- These are project settings. An end user or device can override them, so a device may use other values.
- It does not prove that a device applied the settings or can connect.
- `source` is the last level that changed the section, not the origin of each field.
- The upload order is printed as the API returns it and can contain repeats.
- Idle timeouts must be `-1`, `0` or 10 to 2540 seconds, or the script fails.
- If the response names no project, only your API key decides which project is read.
- 30 seconds in total, 1 MiB response limit, no retries. Keep the key on the server.

**Tested:** CI runs install and a syntax check only. Not run against the live API.
