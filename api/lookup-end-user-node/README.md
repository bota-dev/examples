# Look up an end user by external ID (Node.js)

Find the Bota end user ID for your own user ID. It calls [list end users](https://docs.bota.dev/api-reference/end-users/list) with `external_id`, then [get end user](https://docs.bota.dev/api-reference/end-users/get) to check the match. It only reads. Copy `index.mjs`.

## Run

You need Node.js 22.23.2 or newer and a server-side API key with `end_users:read`.

Put the external ID in a private file, not on the command line. Write it **without a trailing newline**, outside the repository:

```sh
mkdir -m 700 "$HOME/bota-private"
(umask 077; printf '%s' 'your-user-id' > "$HOME/bota-private/external-id.txt")
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
# Fill in .env
npm start
```

| Setting | Value |
| --- | --- |
| `BOTA_API_BASE_URL` | Optional, default `https://api.bota.dev/v1`. HTTPS only, no trailing slash. |
| `BOTA_API_KEY` | Project key with `end_users:read`. |
| `BOTA_PROJECT_ID` | Expected project (`proj_...`). |
| `EXTERNAL_ID_FILE` | Full path of the file with the external ID (1 to 255 characters). |

## Result

```json
{
  "status": "found",
  "end_user_id": "eu_abc123",
  "atomic_snapshot": false,
  "persistent_identity_verified": false
}
```

With no match, `status` is `not_found` and there is no `end_user_id`. Both exit with `0`.

## Good to know

- `not_found` can also mean that the user was deleted or that your key cannot see it. Do not create a new account only because of it.
- Spaces, line breaks and a byte order mark in the file are part of the ID.
- On Linux and macOS the file and its folder must be yours only (`0600` and `0700`); symlinks are rejected. On Windows, set private permissions yourself.
- The external ID is sent in the URL. Redact it in proxy and trace logs.
- An external ID can be deleted and used again. Store the `eu_` ID in your own database.
- 10 seconds per request, 30 seconds in total, no retries.

**Tested:** CI runs install and a syntax check only. Not run against the live API.
