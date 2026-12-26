# Read one recording's Ask history (Node.js)

Print the messages and citations of an existing Ask session about one recording, for one end user. Use it to show chat history in your own app. See [Get Session](https://docs.bota.dev/api-reference/ask/get-session) and [List Messages](https://docs.bota.dev/api-reference/ask/list-messages). Copy [`index.mjs`](index.mjs).

## Run

You need Node.js 22.23.2 or newer, a project API key with `recordings:read` and `ask:read` ([authentication](https://docs.bota.dev/authentication)), and an existing recording-scoped Ask session for that one recording.

```sh
cd api/read-ask-history-node
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
# edit .env
npm start
```

| Setting | Meaning |
| --- | --- |
| `BOTA_API_ORIGIN` | Optional. Default `https://api.bota.dev`. No path. HTTP is allowed only for localhost. |
| `BOTA_API_KEY` | Project secret or restricted key. Keep it on the server. |
| `BOTA_PROJECT_ID` | The project you expect the key to belong to. |
| `BOTA_END_USER_ID` | Owner of the recording and session (`eu_...`). |
| `BOTA_RECORDING_ID` | The recording (`rec_...`). |
| `BOTA_ASK_SESSION_ID` | The session (`as_...`). |

## Result

One line of JSON: `session_id`, `recording_id`, `order`, `atomic_snapshot: false`, `traversal` and `messages`. Each message has `id`, `role`, `content` and `parts` (text, or a citation with `recording_id` and `start_ms`). The exit code is 0 when the last page was reached, 2 when it stopped at 500 messages (partial history is printed), and 1 on failure.

## Good to know

- The output contains private conversation text. Protect `.env` and any saved output.
- In your backend, check the caller and look up the allowed IDs yourself. Do not trust IDs from the client.
- Get Session does not return the owner. The script checks it with a List Sessions filter, before and after reading. It reads up to 10 pages of 50 sessions.
- Messages are printed in the order the API returns them. Do not assume oldest first.
- The session can change while you read. Old assistant text can be incomplete or wrong.
- It stops on unknown part types, or on a citation to another recording. It does not retry. It only sends GET requests.

**Tested:** install and syntax check only. Not run against the live API.
