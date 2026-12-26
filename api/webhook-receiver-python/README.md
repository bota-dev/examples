# Receive Bota webhooks (Python)

A small HTTP server that checks the webhook signature and saves each event in SQLite before it answers 200. See [webhooks](https://docs.bota.dev/webhooks/overview), [signature verification](https://docs.bota.dev/webhooks/overview#signature-verification) and [event types](https://docs.bota.dev/webhooks/events). Copy [`server.py`](server.py).

## Run

You need Python 3.12 or newer (no packages) and the signing secret of your endpoint, from the [Bota dashboard](https://platform.bota.dev) under **Webhooks**. No API key is needed. The script does not load `.env` files.

```sh
cd api/webhook-receiver-python
read -r -s -p 'Webhook signing secret: ' WEBHOOK_SECRET; echo
export WEBHOOK_SECRET
python3 server.py
```

In PowerShell 7: `$env:WEBHOOK_SECRET = Read-Host 'Webhook signing secret' -MaskInput`.

| Setting | Meaning |
| --- | --- |
| `WEBHOOK_SECRET` | The endpoint signing secret. Required. |
| `HOST` | Optional. Default `127.0.0.1`. |
| `PORT` | Optional. Default `4002`. |
| `INBOX_PATH` | Optional. SQLite file, default `private/inbox.sqlite`. Use a private folder. |

## Result

It prints `Listening for POST /webhooks/bota` and stores each event once. It answers 200 (saved, or an identical retry), 401 (bad signature or a timestamp more than 5 minutes off), 409 (same ID, different content), 503 (could not save), or another 4xx for a bad request.

## Good to know

- This is a local teaching server. It handles one request at a time. Do not expose it directly to the internet: use an HTTPS reverse proxy with timeouts and rate limits.
- Verify the raw request bytes. The proxy must pass them unchanged, with `Content-Length` and without compression.
- The example only saves events. Add your own worker. Events can be repeated, late, out of order or missing, so make your actions safe to repeat and check the API from time to time.
- The database holds payloads that can contain private data. It is not encrypted. On Windows, set folder ACLs yourself.
- Keep the database across restarts, or you lose events and the duplicate check.
- `recording.uploaded` alone does not mean that you can delete the recording from the device.

**Tested:** syntax check only. Not run with HTTP requests or with delivery from Bota.
