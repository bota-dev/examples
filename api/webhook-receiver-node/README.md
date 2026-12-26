# Receive Bota webhooks (Node.js)

A small HTTP server that checks the webhook signature and saves each event in SQLite before it answers 200. See [webhooks](https://docs.bota.dev/webhooks/overview) and [signature verification](https://docs.bota.dev/webhooks/overview#signature-verification). Copy [`server.mjs`](server.mjs).

## Run

You need Node.js 22.23.2 or newer and the signing secret of your webhook endpoint. You create the endpoint in the Bota dashboard. No API key is needed.

```sh
cd api/webhook-receiver-node
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
# set WEBHOOK_SECRET in .env
npm start
```

| Setting | Meaning |
| --- | --- |
| `WEBHOOK_SECRET` | The endpoint signing secret (not your API key). |
| `HOST` | Optional. Default `127.0.0.1`. |
| `PORT` | Optional. Default `4001`. |
| `INBOX_PATH` | Optional. SQLite file, default `./inbox.sqlite`. |

Bota cannot reach a local address. For real events, put the server behind an HTTPS reverse proxy and register that URL.

## Result

It listens on `POST /webhooks/bota` and stores each event once. It answers 200 (saved, or an identical retry), 400 (bad event), 401 (bad signature or a timestamp more than 5 minutes off), 409 (same ID, different content), 413 (over 1 MiB) or 503 (could not save).

## Good to know

- Verify the raw request bytes. Do not parse and rebuild the JSON first. Keep the server clock correct.
- The example only saves events. Add your own worker. Events can be repeated, late, out of order or missing, so make your actions safe to repeat and check the API from time to time.
- The database holds payloads that can contain private data. Protect it, and keep it on a persistent disk. If you lose it, you lose the events and the duplicate check.
- Before production, add access control, backups and a retention rule.

**Tested:** local tests with `npm test`, using signed test requests. Delivery from Bota has not been tried.
