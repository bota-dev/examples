# Export one recording's Ask history as Markdown

Saves the messages and citations of one existing Ask session to a new private Markdown file. It only sends GET requests. See [List Messages](https://docs.bota.dev/api-reference/ask/list-messages) and [Get Session](https://docs.bota.dev/api-reference/ask/get-session). Copy [`index.mjs`](index.mjs).

## Run

You need Node.js 22.23.2 or newer, a server-side project key with `recordings:read` and `ask:read` ([Authentication](https://docs.bota.dev/authentication)), and an Ask session whose scope is exactly one recording of the configured end user.

```sh
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
mkdir -m 700 private   # Windows: create it and set a private ACL
npm start
```

| Variable | Meaning |
| --- | --- |
| `BOTA_API_BASE_URL` | HTTPS URL ending in `/v1`. |
| `BOTA_API_KEY` | Secret or restricted project key. |
| `BOTA_PROJECT_ID` | Expected `proj_...` ID. |
| `BOTA_END_USER_ID` | Owner of the recording and session, `eu_...`. |
| `BOTA_RECORDING_ID` | The recording, `rec_...`. |
| `BOTA_ASK_SESSION_ID` | The session, `as_...`. |
| `OUTPUT_PATH` | New `.md` file in an existing private folder. |

## Result

The file has one section per message, headed `User` or `Assistant`, with its content, its parts and citations as plain text such as `Citation: rec_... at 1200 ms.` The script prints `Exported selected Ask history as private Markdown.`

## Good to know

- The file holds private conversation text. Protect it and its backups, and do not commit `.env`.
- Messages keep the order the API returns them. Do not assume oldest first.
- It is not one snapshot: messages can change while pages are read.
- The history is never cut short: above 500 messages (10 pages) the export fails.
- Punctuation is stored as HTML entities and line breaks become spaces, so message text cannot add links or HTML. The raw file is not easy to read.
- An existing file is never overwritten. A crash can leave a `.partial` file; a failure can also come after the file was saved. Check the folder before you retry.

**Tested:** install and syntax check only. No automated tests. Not run against the live API.
