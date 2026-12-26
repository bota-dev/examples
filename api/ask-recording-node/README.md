# Ask one recording with Node.js

Asks one question about one existing recording and prints the answer with citations. It [creates an Ask session](https://docs.bota.dev/api-reference/ask/create-session) for that recording and [sends one message](https://docs.bota.dev/api-reference/ask/send-message). Copy [`index.mjs`](index.mjs).

## Run

You need:

- Node.js 22.23.2 or newer (it uses the built-in `node:sqlite`).
- A server-side project key with `recordings:read`, `ask:read` and `ask:write` ([Authentication](https://docs.bota.dev/authentication)).
- An Ask provider configured for the project.
- A recording of the configured end user with a ready transcription.

```sh
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
npm start
```

| Variable | Meaning |
| --- | --- |
| `BOTA_API_ORIGIN` | Optional, default `https://api.bota.dev`. HTTPS, or HTTP on localhost. No path. |
| `BOTA_API_KEY` | Secret or restricted project key. |
| `BOTA_END_USER_ID` | Owner of the recording, `eu_...`. |
| `BOTA_RECORDING_ID` | The recording, `rec_...`. |
| `BOTA_QUESTION` | 1 to 10,000 characters. |
| `BOTA_ASK_PROVIDER` | `gemini`, `openai` or `claude`. |

## Result

It prints JSON with `session_id`, `recording_id`, `message_id`, `answer` and `citations` (`recording_id`, `start_ms`). An answer can have no citations.

## Good to know

- Generating an answer can cost money. The session and its messages stay in the cloud; nothing is deleted.
- `.state/ask.sqlite` holds one question. If you run again, the script only reads: it prints the saved answer and never sends the question again.
- After a timeout, error or crash, keep `.state/`. Run again later to see if the answer arrived. If no session ID was saved, or the session has no answer, check the sessions in your project by hand. Do not delete `.state/` or use another folder to force a retry: you can create a duplicate.
- To ask a new question, first settle the old one and archive `.state/`, or use a fresh directory. Changing the settings alone fails.
- Keep `.env`, `.state/` and the answers private. The journal holds IDs and a hash of the question, and a short question can be guessed from its hash. Never put the key in a browser or mobile app. In a multi-user backend, take both IDs from the signed-in user.

**Tested:** install and syntax check only. No automated tests. Not run against the live API.
