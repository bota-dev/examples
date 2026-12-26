# Start and stop a recording remotely

Choose a device, start or stop a recording, and see whether the device really did it.
The commands go through the Bota API to a device that is online over WiFi, cellular or
the phone app it is connected to. The page needs no Bluetooth, so it works in any
current browser.

[backend](backend) is a small Node.js server. It keeps the Bota API key and also
serves the web page in [backend/public](backend/public).

## Run

You need Node.js **22.23.2 or newer**, a test project, a device that is
[bound to an end user](../device-binding/README.md) and online, and an API key.
A restricted key needs `devices:read` and `devices:write`; see
[Authentication](https://docs.bota.dev/authentication). There is nothing to install.

```sh
cd end-to-end/recording-control/backend
cp .env.example .env   # then fill in the values
npm start
```

Open `http://127.0.0.1:8789`, enter your `APP_ACCESS_TOKEN` and choose a device.

**A start command records real audio.** Tell the people nearby first.

## How it works

| Step | Page | Backend | Bota API |
| --- | --- | --- | --- |
| 1 | Show the device and its last report | Check that the user owns the device | [Get device](https://docs.bota.dev/api-reference/devices/get) |
| 2 | Send start or stop with a new key | Save the request, then send it once | [Create command](https://docs.bota.dev/api-reference/devices/create-command) |
| 3 | Ask for the result every 2 seconds | Read that one command | [Command status](https://docs.bota.dev/api-reference/devices/create-command) |

| Command status | What it means |
| --- | --- |
| `pending`, `delivered` | Bota has the command or passed it on. The device has **not** confirmed it. |
| `executed` | The device confirmed it, or its next report showed the change. |
| `failed`, `expired`, `cancelled` | It did not happen, or nobody can say. Look at the device before you try again. |

Bota accepts a command only if the device reported in the last 60 seconds. A command
that the device does not pick up expires after 60 seconds, so a recording never starts
unexpectedly later.

## Backend routes

Every request needs `Authorization: Bearer <APP_ACCESS_TOKEN>`.

| Route | Body | Result |
| --- | --- | --- |
| `GET /api/devices` | | The user's devices: `id` and `name` |
| `GET /api/devices/{id}/state` | | Last report: `recording_state`, `battery_percent`, `last_heartbeat_at` |
| `POST /api/devices/{id}/commands` | `type`, `idempotency_key` (a UUID), optional `ttl_seconds` (10 to 300) | The command |
| `GET /api/devices/{id}/commands/{command}` | | The command, with its current `status` |
| `GET /api/devices/{id}/commands` | | Recent commands this user sent through this backend |

`type` is `start_recording` or `stop_recording`. If an answer is lost, **send the same
request again with the same key**: it never starts a second recording. The backend saves
each request in SQLite, so this also works after a restart. A repeat after the time limit
is refused with `request_expired`.

## Before you use it in your product

- **Replace the sign-in.** This example has one shared access token and one fixed end user.
  Take the end user from your own signed-in user, never from the request.
- **Run it behind HTTPS.** This server listens only on your own computer.
- Follow your local rules on consent to recording.
- The database belongs to one running backend. With several servers, use your own database.

Copy [control.mjs](backend/control.mjs) for the API calls and
[recording.js](backend/public/recording.js) for sending a command and following it.

## Checks

```sh
cd end-to-end/recording-control/backend
npm run check
npm test
```

The tests use a local fake Bota API. They cover lost answers, a restart, late repeats,
refused commands and devices that belong to someone else.

**Not tested yet:** the live API and a real device.
