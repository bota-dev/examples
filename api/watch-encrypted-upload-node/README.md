# Watch an encrypted upload (Node.js)

Follow one existing Encrypted Upload v2 session until it is published or ends. It only reads. See [session status](https://docs.bota.dev/api-reference/uploads/encrypted-v2#get-session-status). Copy [`index.mjs`](index.mjs).

## Run

You need Node.js 22.23.2 or newer, an existing upload session, and a project secret key, or a restricted key with `recordings:write`, `recordings:read` and `devices:read`. `recordings:write` is needed even though this only reads.

```sh
cd api/watch-encrypted-upload-node
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
# edit .env
npm start
```

| Setting | Meaning |
| --- | --- |
| `BOTA_API_BASE_URL` | Optional. Default `https://api.bota.dev/v1`. HTTPS only. |
| `BOTA_API_KEY` | Project key. Keep it on the server. |
| `BOTA_PROJECT_ID` | Expected project. |
| `BOTA_END_USER_ID` | Owner of the device and recording. |
| `BOTA_DEVICE_ID` | Cloud device ID (`dev_...`). |
| `BOTA_RECORDING_ID` | The device recording (`rec_...`). |
| `BOTA_UPLOAD_SESSION_ID` | Saved session UUID, lowercase. |
| `BOTA_UPLOAD_OWNER_REVISION` | Saved owner revision, `1` to `4294967295`. |

## Result

JSON with `data` (`profile`, `session_id`, `owner_revision`, `state`, `channel`, `policy`, `expires_at`, `published_at`), `observations`, `observed_at`, `stopped_by` and `false` markers. It checks every 2 seconds, at most 30 times or 90 seconds. Exit code 0: `published`. Exit code 2: `failed`, `cancelled`, `expired`, or time ran out. Exit code 1: an error.

## Good to know

- Do not delete the recording from the device because of this output. `published` is a backend report. Deletion needs the signed receipt, verified by the device or SDK.
- Running out of time does not cancel the session. Check the same session again; do not replace it.
- Current ownership does not prove who owned the device when the session was created. Keep your own record.
- The API response holds signed authorization data. This script does not print or save it. Keep it that way in your code.

**Tested:** install and syntax check only. Not run against the live API or a device.
