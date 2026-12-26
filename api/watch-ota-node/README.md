# Watch a firmware update assignment (Node.js)

Follow one existing over-the-air (OTA) assignment until it ends. It only reads; it does not assign or install firmware. See [Get Device OTA Status](https://docs.bota.dev/api-reference/firmware/get-ota) and [firmware updates](https://docs.bota.dev/guides/firmware-updates). Copy [`index.mjs`](index.mjs).

## Run

You need Node.js 22.23.2 or newer, a project API key with `devices:read`, and the ID of an existing OTA assignment on a bound device.

```sh
cd api/watch-ota-node
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
# edit .env
npm start
```

| Setting | Meaning |
| --- | --- |
| `BOTA_API_BASE_URL` | Optional. Default `https://api.bota.dev/v1`. HTTPS only. |
| `BOTA_API_KEY` | Project API key. Keep it on the server. |
| `BOTA_PROJECT_ID` | Expected project. |
| `BOTA_END_USER_ID` | Owner of the device (`eu_...`). |
| `BOTA_DEVICE_ID` | Cloud device ID (`dev_...`). |
| `BOTA_OTA_ASSIGNMENT_ID` | The assignment (`ota_...`). |
| `BOTA_FIRMWARE_RELEASE_ID` | Its firmware release (`fw_...`). |

## Result

It prints nothing until the assignment ends. Then it prints JSON with `data` (`id`, `device_id`, `firmware_release_id`, `status`, `assigned_at`, `delivered_at`, `applied_at`), `observations`, `observed_at` and `false` markers. Exit code 0: `applied`. Exit code 1: `failed`, `cancelled`, time ran out (5 minutes) or an error.

## Good to know

- `applied` means the device reported the new version. It does not prove that the device rebooted or that the firmware works.
- The API returns only the latest assignment. If a newer one appears, the script stops.
- Running out of time does not cancel or change the update.
- Old assignments can be from before the device changed owner. Check that the caller may see them. Do not use this as it is to show history to end users.

**Tested:** install and syntax check only. Not run against the live API or a device.
