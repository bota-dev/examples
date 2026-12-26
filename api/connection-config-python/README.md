# Read connection configuration (Python)

Reads the resolved cloud connection settings of one device: allowed connections, heartbeat connections, upload preference and idle timeouts. It only sends GET requests. See [Hierarchical configuration](https://docs.bota.dev/guides/hierarchical-config). Copy [`main.py`](main.py).

## Run

You need Python 3.12 or newer, a server-side project key with `devices:read` and `config:read`, and a device that is bound to the configured end user. No hardware is needed. There is nothing to install.

Set the variables in your shell or secret manager (the script does not load `.env` files), then run:

```sh
python3 main.py    # Windows: py -3.12 main.py
```

| Variable | Meaning |
| --- | --- |
| `BOTA_API_BASE_URL` | HTTPS URL ending in `/v1`, for example `https://api.bota.dev/v1`. |
| `BOTA_API_KEY` | `sk_test_*`, `sk_live_*` or `rk_*` project key. |
| `BOTA_PROJECT_ID` | Expected `proj_*` ID. |
| `BOTA_END_USER_ID` | Owner of the device, `eu_*`. |
| `BOTA_DEVICE_ID` | Device to read, `dev_*`. |

## Result

It prints JSON with `device_id`, `selected_connection`, `source`, and flags that are all `false` (for example `device_applied_state_verified`).

`selected_connection` contains:

- `enabled_connections` and `heartbeat_enabled_connections`: `wifi` and `cellular` booleans. A heartbeat also needs the general connection to be enabled.
- `upload_network_preference`: one to three of `wifi`, `ble`, `cellular`.
- `power_management`: `wifi_idle_timeout_seconds` and `cellular_idle_timeout_seconds`. `-1` keeps the radio on, `0` turns it off right after the work, otherwise `10` to `2540` seconds.

## Good to know

- These are cloud settings. They do not show that the device applied them or can connect. Released firmware rounds positive timeouts down to 10-second units.
- Arrays merge by position across configuration levels. A shorter preference list can keep old entries at the end, so a type can appear twice.
- `source` is the last level that overrode something in this section. It is not the source of each field.
- The three reads are not one snapshot. Settings or the owner can change between them.
- The script stops if a field is missing or outside these values. It does not retry.
- Keep the key on the server. In your own app, check that the signed-in user may read this device.

**Tested:** syntax check only. No automated tests. Not run against the live API or a device.
