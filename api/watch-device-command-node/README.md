# Watch a device command (Node.js)

Follow the status of one existing `start_recording`, `stop_recording` or `trigger_upload` command until it finishes. It only reads. See the [command lifecycle](https://docs.bota.dev/api-reference/devices/create-command). Copy [`index.mjs`](index.mjs).

## Run

You need Node.js 22.23.2 or newer, a project API key with `devices:read`, and an existing command on a device bound to the end user you set.

```sh
cd api/watch-device-command-node
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
# edit .env
npm start
```

| Setting | Meaning |
| --- | --- |
| `BOTA_API_BASE_URL` | Optional. Default `https://api.bota.dev/v1`. HTTPS only. |
| `BOTA_API_KEY` | Project secret or restricted key. Keep it on the server. |
| `BOTA_PROJECT_ID` | Expected project. |
| `BOTA_END_USER_ID` | Owner of the device (`eu_...`). |
| `BOTA_DEVICE_ID` | Cloud device ID (`dev_...`), not the serial number. |
| `BOTA_COMMAND_ID` | The command (`cmd_...`). |

## Result

JSON with `data` (`id`, `device_id`, `type`, `status`), `observations`, `observed_at`, `stopped_by` and several `false` markers that show what was not checked. It checks every 2 seconds, at most 30 times or 90 seconds. Exit code 0: `executed`. Exit code 2: `failed`, `expired`, `cancelled`, or time ran out. Exit code 1: an error.

## Good to know

- `executed` is a backend report. It does not prove that the device did the action. For `trigger_upload`, it does not mean that the upload finished.
- Running out of time does not cancel the command. Check the same command again; do not create a new one to get a better result.
- Current ownership does not prove who owned the device when the command was created. Keep your own record of who asked for it.
- In your backend, choose the allowed IDs from your own authentication, not from client input.

**Tested:** install and syntax check only. Not run against the live API or a device.
