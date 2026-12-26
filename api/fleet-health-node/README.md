# Read project fleet health counts (Node.js)

Print how many devices in your project are online, low on battery, or nearly full. It makes one [fleet status](https://docs.bota.dev/api-reference/devices/fleet-status) call and changes nothing. Copy `index.mjs`.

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
| `BOTA_API_BASE_URL` | API address ending in `/v1`, for example `https://api.bota.dev/v1`. HTTPS only. |
| `BOTA_API_KEY` | Project key with `devices:read`. |
| `BOTA_PROJECT_ID` | Your project (`proj_...`). |

## Result

It prints JSON with the three counts, the time of the read, and labels that say what was not checked. Part of the output:

```json
"counts": {
  "online_count": 15,
  "low_battery_count": 3,
  "storage_full_count": 1
}
```

## Good to know

- The counts cover the whole project, all end users included. Do not expose this to an end user without your own permission check.
- The counts come from stored heartbeat data and can be old. "Online" does not prove that a device can be reached now.
- One device can be in more than one count. The sum is not the number of devices.
- The API response also contains device rows. The script reads them and prints none of them. A large fleet can exceed the 1 MiB response limit; then the script fails.
- The response may not name a project. Check that your key belongs to the expected project.
- One request, 10 second timeout, no retries.

**Tested:** CI runs install and a syntax check only. Not run against the live API.
