# List a bounded owned-device inventory

List the devices bound to one end user, with model and firmware version. It makes one [list devices](https://docs.bota.dev/api-reference/devices/list) call and only reads. Copy `index.mjs`.

## Run

You need Node.js 22.23.2 or newer and a server-side API key with `devices:read`.

```sh
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
# Fill in .env
npm start
```

| Setting | Value |
| --- | --- |
| `BOTA_API_ORIGIN` | Optional, default `https://api.bota.dev`. No `/v1` and no path. HTTPS, or HTTP on localhost. |
| `BOTA_API_KEY` | Project key with `devices:read`. |
| `BOTA_END_USER_ID` | End user (`eu_...`) whose devices you list. |
| `BOTA_LIMIT` | Optional. 1 to 100, default 25. |

## Result

```json
{
  "data": [],
  "requested_limit": 25,
  "has_more": false,
  "pagination_attempted": false,
  "inventory_complete": false
}
```

Each device has `id`, `model`, `firmware_version`, `status`, `end_user_id`, `created_at` and `updated_at`. An unknown model is shown as `unknown`.

## Good to know

- It reads **one page only**. If `has_more` is `true`, devices are missing, and the exit code is still `0`. `inventory_complete` is always `false`.
- It fails if any returned device is not bound to this end user.
- The stored firmware version and status do not prove that a device is connected now.
- In a multi-user app, take the end user from the signed-in user. Keep the key on the server.
- `devices.json` is ignored by Git. Other output file names are not.
- 30 second timeout, 1 MiB response limit, no retries.

**Tested:** CI runs install and a syntax check only. Not run against the live API.
