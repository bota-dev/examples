# Read end-user connection configuration (Node.js)

Reads the resolved cloud connection settings of one end user. It only sends GET requests. See [Hierarchical configuration](https://docs.bota.dev/guides/hierarchical-config) and [Get End User](https://docs.bota.dev/api-reference/end-users/get). Copy [`index.mjs`](index.mjs).

## Run

You need Node.js 22.23.2 or newer and a server-side project key with `end_users:read` and `config:read`.

```sh
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
npm start
```

| Variable | Meaning |
| --- | --- |
| `BOTA_API_BASE_URL` | HTTPS URL ending in `/v1`. |
| `BOTA_API_KEY` | Secret or restricted project key. |
| `BOTA_PROJECT_ID` | Expected `proj_*` ID. The key selects the project. |
| `BOTA_END_USER_ID` | The end user, `eu_*`. |

## Result

It prints JSON with `selected_connection`, `source`, `assignment_generation_observed` and flags that are `false` (for example `device_applied_state_verified`).

`selected_connection` contains `enabled_connections` and `heartbeat_enabled_connections` (`wifi`, `cellular`), `upload_network_preference` (`wifi`, `ble`, `cellular`) and the two idle timeouts in `power_management`. A timeout of `-1` keeps the radio on, `0` turns it off right after the work, otherwise it is `10` to `2540` seconds.

## Good to know

- Device overrides are not included. To read one device, see [connection-config-python](../connection-config-python/).
- These are cloud settings. They do not show that a device applied them or can connect. Released firmware rounds positive timeouts down to 10-second units.
- Arrays merge by position. A shorter preference list can keep old entries, so a type can appear twice.
- `source` is the last level that overrode something in this section, not the source of each field.
- The reads are not one snapshot.
- A missing or unexpected field stops the run. There is no retry.
- Keep the key on the server. In your own app, check that the signed-in user may read this end user.

**Tested:** install and syntax check only. No automated tests. Not run against the live API.
