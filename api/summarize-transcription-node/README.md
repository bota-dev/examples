# Summarize an existing transcription (Node.js)

Create one structured summary from a completed transcription, wait for it and print it. A local journal stops a rerun from creating it twice. See [Create Summary](https://docs.bota.dev/api-reference/ai/summaries/create) and [Get Summary](https://docs.bota.dev/api-reference/ai/summaries/get). Copy [`index.mjs`](index.mjs).

## Run

You need Node.js 22.23.2 or newer and a project API key with `transcriptions:read`, `recordings:read`, `config:read`, `summaries:read` and `summaries:write`. You also need a completed transcription. Automatic summaries (`auto_summary`) must be off for it.

```sh
cd api/summarize-transcription-node
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
# edit .env
npm start
```

| Setting | Meaning |
| --- | --- |
| `BOTA_API_BASE_URL` | Optional. Default `https://api.bota.dev/v1`. |
| `BOTA_API_KEY` | Project API key. Keep it on the server. |
| `BOTA_PROJECT_ID` | Expected project. |
| `BOTA_TRANSCRIPTION_ID` | The completed transcription (`txn_...`). |
| `BOTA_TEMPLATE_ID` | Optional. Default `tmpl_general_notes`; or `tmpl_sales_call`, `tmpl_clinical_soap`, `tmpl_legal_memo`. |
| `BOTA_SUMMARY_PROVIDER` | Optional. `gemini` (default), `openai` or `claude`. |
| `SUMMARY_STATE_PATH` | Optional. Journal file, default `./state/summary.sqlite`. |

## Result

It prints JSON with `id`, `transcription_id`, `template_id`, `provider` and `output` (the summary). It checks every 2 seconds for up to 5 minutes. To capture clean JSON, use `npm run --silent start`.

## Good to know

- A summary request can cost money. The output can contain sensitive text.
- If a summary with this template already exists, the script stops. A new request could replace it. Do not let another process create summaries at the same time.
- After a timeout or restart, run the same command again. With a saved ID it only reads.
- If the create request fails without an answer, run `npm start -- --inspect` to list summaries. After you have identified yours, run `npm start -- --summary-id sum_...`.
- Do not delete or change the journal to force a retry. One journal fits one project, transcription, template and provider.
- A failed job is not replaced.

## How it works

1. Read the transcription and recording, and check that automatic summary is off.
2. List existing summaries.
3. Save the intent, send one `POST /v1/summaries`, save the ID.
4. Poll `GET /v1/summaries/{id}`.

**Tested:** offline tests with `npm test`. One live run with Gemini and `tmpl_general_notes` passed; other providers and templates were not run live.
