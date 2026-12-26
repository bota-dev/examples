# Read project upload settings (Node.js)

Print four upload settings for your project: streaming on or off, chunk size, flush interval and daily data limit. Use it to check what your devices should inherit. See [hierarchical configuration](https://docs.bota.dev/guides/hierarchical-config). Copy [`index.mjs`](index.mjs). For one device, use [`upload-config-node`](../upload-config-node/README.md).

## Run

You need Node.js 22.23.2 or newer and a project API key (`sk_test_*`, `sk_live_*`, or `rk_*` with `config:read`).

```sh
cd api/project-upload-config-node
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
# edit .env
npm start
```

| Setting | Meaning |
| --- | --- |
| `BOTA_API_BASE_URL` | Your trusted HTTPS API URL ending in `/v1`, for example `https://api.bota.dev/v1`. |
| `BOTA_API_KEY` | Project API key. Keep it on the server. |
| `BOTA_PROJECT_ID` | The `proj_*` ID you expect the key to belong to. |

## Result

It prints JSON. `selected_upload` holds `streaming_enabled`, `streaming_chunk_kb` (64 to 1024), `streaming_flush_interval_seconds` (0 to 255; 0 turns timed flushing off) and `daily_data_limit_mb` (0 to 10000). `source` is `default`, `organization` or `project`. On any error it prints a message, no settings, and exits with code 1.

## Good to know

- The API key selects the project, not `BOTA_PROJECT_ID`. The response normally has no project ID, so check the key's project yourself.
- These are cloud settings. They do not show that a device applied them. Some firmware uses a fixed chunk size.
- For `daily_data_limit_mb`, levels are combined by the smallest number. So a `0` (documented as unlimited) can win over a higher limit. Do not read this value as an enforced limit.
- The URL in `BOTA_API_BASE_URL` receives your key. Never take it from an app user.
- Each request has a 10-second limit and no retries. It changes nothing, so you can run it again.

**Tested:** install and syntax check only. Not run against the live API.
