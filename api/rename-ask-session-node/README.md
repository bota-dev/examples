# Rename one Ask session (Node.js)

Rename an existing Ask session about one recording. A local journal stops a retry from sending it twice. See [List Sessions](https://docs.bota.dev/api-reference/ask/list-sessions) and [Update Session](https://docs.bota.dev/api-reference/ask/update-session). Copy [`index.mjs`](index.mjs).

## Run

You need Node.js 22.23.2 or newer and a project API key with `end_users:read`, `recordings:read` and permission to read and update Ask sessions. The session must be scoped to exactly one recording, owned by the end user you set.

```sh
cd api/rename-ask-session-node
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
# edit .env
mkdir -m 700 .private  # then write the new title into .private/title.txt
chmod 600 .private/title.txt
npm start
```

On Windows, set ACLs yourself; the script does not check them.

| Setting | Meaning |
| --- | --- |
| `BOTA_API_ORIGIN` | Optional. Default `https://api.bota.dev`. HTTPS only, no path. |
| `BOTA_API_KEY` | Project secret or restricted key. Keep it on the server. |
| `BOTA_PROJECT_ID` | Expected project (`proj_...`). |
| `BOTA_END_USER_ID` | Owner of the session (`eu_...`). |
| `BOTA_RECORDING_ID` | The recording (`rec_...`). |
| `BOTA_ASK_SESSION_ID` | The session (`as_...`). |
| `TITLE_FILE` | Private file with the new title: 1 to 200 characters, at most 4096 bytes. Outer spaces are trimmed. |
| `JOURNAL_FILE` | Private SQLite file for this one rename. Its folder must exist. |

## Result

```json
{"session_id":"as_example","recording_id":"rec_example","patch_acknowledged":true,"observed_title_match":true,"observation":"acknowledged_outcome","atomic_snapshot":false}
```

Exit codes: 0 accepted and matching, 2 uncertain or different, 1 error.

## Good to know

- The journal is written before the request. After that, later runs only read. They never send the rename again, even after a timeout or a crash.
- After an unclear failure, keep the journal and the title file, and check the session yourself. Do not delete the journal or make a new one to force a retry.
- Use one journal per rename.
- Another writer (including automatic titles) can overwrite your title. A matching title in an uncertain run does not prove that your request caused it.
- The journal is private: it holds IDs and a title hash.
- In your backend, check the caller and do not accept IDs or file paths from the client.

**Tested:** install and syntax check only. Not run against the live API.
