# Create or reuse an end user (Node.js)

Finds the Bota end user for one ID from your own application (`external_id`), and [creates it](https://docs.bota.dev/api-reference/end-users/create) only if it does not exist. See also [list by external ID](https://docs.bota.dev/api-reference/end-users/list). Copy [`index.mjs`](index.mjs).

## Run

You need Node.js 22.23.2 or newer and a server-side project key with `end_users:read` and `end_users:write`. Prefer a test environment.

```sh
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
npm start
```

| Variable | Meaning |
| --- | --- |
| `BOTA_API_ORIGIN` | Optional, default `https://api.bota.dev`. HTTPS, or HTTP on localhost. No path. |
| `BOTA_API_KEY` | Secret or restricted project key. |
| `BOTA_PROJECT_ID` | Expected `proj_*` ID. The key, not this value, selects the project. |
| `BOTA_EXTERNAL_ID` | Your application's stable user ID, 1 to 255 characters, no spaces at the ends. |

## Result

```json
{
  "end_user_id": "eu_example",
  "external_id": "your-application-id",
  "resolution": "created"
}
```

`resolution` is `created`, `existing` or `reconciled` (found after an earlier attempt with an unknown result).

## Good to know

- `.state/end-user.sqlite` saves the intent before the only POST. After that, every run only reads. If a create failed and no user is found, the script stops; check your project records by hand.
- Do not delete or move the journal, or use another folder, to force a second create.
- After you delete an end user, the same `external_id` can get a new `eu_*` ID, without the old history. The script stops if the ID differs from the saved one.
- Deleting an end user can affect its devices and their access. The script deletes nothing.
- One journal covers one external ID on one machine. Another process elsewhere can still create the same user first.
- Keep `.env`, `.state/` and the output private. On Windows, restrict the folder with ACLs. In your backend, take the external ID from your signed-in user, and store the mapping in your own database.

**Tested:** install and syntax check only. No automated tests. Not run against the live API.
