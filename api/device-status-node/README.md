# Read one device's cloud status

Prints the battery, storage, recording and heartbeat values that one device last reported to the cloud. It uses [Get Device](https://docs.bota.dev/api-reference/devices/get) and [Get Device State](https://docs.bota.dev/api-reference/devices/get-state). Copy [`index.mjs`](index.mjs).

## Run

You need Node.js 22.23.2 or newer, a server-side project key with `devices:read`, and a device bound to the configured end user. No hardware is needed.

```sh
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
npm start
```

| Variable | Meaning |
| --- | --- |
| `BOTA_API_ORIGIN` | Optional, default `https://api.bota.dev`. HTTPS, or HTTP on localhost. No path. |
| `BOTA_API_KEY` | Secret or restricted project key. |
| `BOTA_END_USER_ID` | Owner of the device, `eu_...`. |
| `BOTA_DEVICE_ID` | Cloud device ID, `dev_...`. |

## Result

It prints JSON with `device_id`, `observed_at`, `evidence: "cloud_reported_snapshot"`, heartbeat time, age and freshness, battery, storage, reported device state, pending recordings, last sync time, and the last channels that saw and synced the device. Missing values are `null`; an unknown device state is `"unknown"`.

`heartbeat_freshness` is `recent_report` (under 15 minutes old), `stale_report`, `future_timestamp` or `not_reported`.

## Good to know

- `recent_report` does not mean the device is online or reachable now. All values come from its last report, and the age depends on your computer's clock.
- The channel names are history. Do not use them to decide whether to connect over Bluetooth.
- The three reads are not one snapshot. The device can be rebound between them.
- There is no polling or retry. All three requests share a 30-second limit.
- Keep the key and the output private. In a multi-user backend, check on the server which device the caller may read.

**Tested:** install and syntax check only. No automated tests. Not run against the live API or a device.
