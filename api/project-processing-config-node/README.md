# Read project processing configuration (Node.js)

Print which automatic processing steps are enabled for your project: transcription, summary, embedding and enhancement. Use it to check the setting before you expect jobs to start. See [hierarchical configuration](https://docs.bota.dev/guides/hierarchical-config) and [auto-processing](https://docs.bota.dev/guides/auto-processing). Copy [`index.mjs`](index.mjs).

## Run

You need Node.js 22.23.2 or newer and a project API key (`sk_test_*`, `sk_live_*`, or `rk_*` with `config:read`).

```sh
cd api/project-processing-config-node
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

It prints JSON. `selected_processing` holds `auto_transcription`, `auto_summary`, `auto_embedding` and `auto_enhancement`, each as `{ "enabled": true | false }`. `source` is `default`, `organization` or `project`. The other fields are `false` markers that show what this read did not check. On any error it prints a message and exits with code 1.

## Good to know

- The API key selects the project, not `BOTA_PROJECT_ID`. The response normally has no project ID, so check the key's project yourself.
- `source` is the last level that overrode the section. It does not tell you where each value came from.
- `enabled: true` does not prove that a job will run. The provider must also be set up, and end-user or device overrides are not read here.
- The URL in `BOTA_API_BASE_URL` receives your key. Never take it from an app user.
- The read has a 10-second limit and no retries. It changes nothing, so you can run it again.

**Tested:** install and syntax check only. Not run against the live API.
