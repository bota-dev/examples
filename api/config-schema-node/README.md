# Discover configuration schema metadata

Lists the configuration sections that the API knows, with one `GET /v1/config/schema`. Use it to see which sections exist and at which levels you can override them. See [Hierarchical configuration](https://docs.bota.dev/guides/hierarchical-config) and the [OpenAPI file](https://docs.bota.dev/api-reference/openapi.json). Copy [`index.mjs`](index.mjs).

## Run

You need Node.js 22.23.2 or newer and a server-side project key with `config:read`.

```sh
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
npm start
```

| Variable | Meaning |
| --- | --- |
| `BOTA_API_ORIGIN` | Optional, default `https://api.bota.dev`. HTTPS, or HTTP on localhost. No path. |
| `BOTA_API_KEY` | `sk_test_*`, `sk_live_*` or `rk_*` key. |
| `BOTA_PROJECT_ID` | Expected `proj_*` ID. |

## Result

It prints `{ "data": [...] }`. Each row has four fields:

```json
{
  "section": "upload",
  "description": "Upload behavior, data limits, and scheduling settings",
  "levels": ["organization", "project", "end_user", "device"],
  "merge_strategy": "merge_deep"
}
```

It does not print defaults or current settings. A one-line note also goes to stderr.

## Good to know

- `BOTA_PROJECT_ID` does not prove which project your key belongs to. The script compares it only if the response contains `project_id`. Check the key yourself.
- `levels` shows where a value can be overridden, not what your key may write. A section's `merge_strategy` can differ for single fields.
- A listed section does not mean that devices or processing apply it. The list can also differ between releases, so do not hardcode it.
- Treat `description` as untrusted text if you display it.
- Do not commit `.env` or put the key in a browser or mobile app.

**Tested:** install and syntax check only. No automated tests. Not run against the live API.
