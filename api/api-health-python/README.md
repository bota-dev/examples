# Credential-free API health probe (Python)

Calls [`GET /health`](https://docs.bota.dev/api-reference/api-status) once, without an API key, and prints what the server reports about its database. Use it as a small start for your own health check. Copy [`main.py`](main.py).

## Run

You need Python 3.12 or newer. There is nothing to install.

```sh
BOTA_API_ORIGIN=https://api.bota.dev python3 main.py
```

On Windows PowerShell:

```powershell
$env:BOTA_API_ORIGIN = 'https://api.bota.dev'
py -3.12 main.py
```

The script does not load `.env` files.

| Variable | Meaning |
| --- | --- |
| `BOTA_API_ORIGIN` | Required. HTTPS origin such as `https://api.bota.dev`, with an optional port. No path (so no `/v1`), query, fragment or credentials. |

## Result

It prints JSON with `selected_report` (`status`, `database`), `http_status`, `observed_at_utc`, `elapsed_seconds`, an `evidence` label and several `*_verified: false` flags.

| Exit code | Meaning |
| --- | --- |
| `0` | HTTP 200: `healthy`, database `connected` |
| `2` | HTTP 503: `unhealthy`, database `disconnected` |
| `1` | No usable report: wrong setting, network error, or another status or response shape |

## Good to know

- A healthy result covers only the database check at that moment. It says nothing about storage, processing, devices or uptime.
- The script accepts only the exact fields `status`, `database` and `billing`. If the response adds or changes a field, it exits with `1`.
- It does not retry or follow redirects. A request has a 10-second limit, but a slow DNS lookup can take longer.
- Do not let an app user choose the origin.

**Tested:** syntax check only. No automated tests.
