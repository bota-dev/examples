# Export general notes as Markdown

Saves one completed summary made with the `tmpl_general_notes` template as a Markdown file. It only reads; it creates no jobs. See [Get Summary](https://docs.bota.dev/api-reference/ai/summaries/get#tmpl_general_notes). Copy [`index.mjs`](index.mjs).

## Run

You need Node.js 22.23.2 or newer, a server-side project key with `recordings:read`, `transcriptions:read` and `summaries:read`, and a completed general-notes summary without a custom prompt.

```sh
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
npm start
```

| Variable | Meaning |
| --- | --- |
| `BOTA_API_BASE_URL` | HTTPS URL ending in `/v1` (HTTP only on localhost). |
| `BOTA_API_KEY` | Secret or restricted project key. |
| `BOTA_PROJECT_ID` | Expected project. |
| `BOTA_END_USER_ID` | Owner of the recording, `eu_...`. |
| `BOTA_RECORDING_ID` | Source recording, `rec_...`. |
| `BOTA_TRANSCRIPTION_ID` | Completed transcription of it, `txn_...`. |
| `BOTA_SUMMARY_ID` | The summary, `sum_...`. |
| `OUTPUT_PATH` | New file in an existing folder. `.env.example` uses `general-notes.md`. |

## Result

The file has the sections Overview, Key points, Action items, Participants and Decisions. An empty list shows `None reported.` The script prints `Exported completed general notes to OUTPUT_PATH.`

## Good to know

- The notes can contain personal data and model errors. Use recordings you have consent for, and review before you share.
- The script does not check that the folder is private. Choose a safe folder; on Windows, set its ACL. A file name other than the default may not be ignored by Git.
- Other summary templates and custom prompts are rejected. A pending or failed summary stops the run.
- Punctuation is stored as HTML entities, so the raw file is not easy to read, and model formatting is lost.
- An existing file is never overwritten. A crash can leave a `.partial` file; check the folder before you retry.

**Tested:** install and syntax check only. No automated tests. Not run against the live API.
