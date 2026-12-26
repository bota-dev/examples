# Read project upload-security policy (Node.js)

Print your project's encrypted upload policy: `legacy_allowed`, `v2_preferred` or `v2_required`. Use it to check the setting before you roll out encrypted uploads. See [hierarchical configuration](https://docs.bota.dev/guides/hierarchical-config) and [Encrypted Upload v2](https://docs.bota.dev/api-reference/uploads/encrypted-v2). Copy [`index.mjs`](index.mjs).

## Run

You need Node.js 22.23.2 or newer and a project API key (`sk_test_*`, `sk_live_*`, or `rk_*` with `config:read`).

```sh
cd api/project-upload-security-node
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

It prints JSON with `selected_upload_security.encrypted_upload_policy`, `source` (`default`, `organization` or `project`) and several `false` markers that show what was not checked. On any error it prints a message, no policy, and exits with code 1.

## Good to know

- The policy is only a setting. It does not prove that a recording is encrypted or that a device enforces it. It never allows you to delete a recording from a device.
- If the read fails, do not fall back to a weaker policy or a guessed default.
- The API key selects the project, not `BOTA_PROJECT_ID`. The response normally has no project ID, so check the key's project yourself.
- Device overrides are not read here. A lower level cannot make the policy weaker than a higher level.
- The URL in `BOTA_API_BASE_URL` receives your key. Never take it from an app user.

**Tested:** install and syntax check only. Not run against the live API.
