# Custom summary (Python)

[Creates a summary](https://docs.bota.dev/api-reference/ai/summaries/create) of a completed transcription with your own prompt, waits for it, and prints the result. Copy [`main.py`](main.py).

## Run

You need Python 3.12 or newer, a server-side project key with `recordings:read`, `transcriptions:read`, `summaries:read` and `summaries:write`, and a completed transcription of a recording owned by the configured end user. There is nothing to install.

Create a private folder (`mkdir -m 700 private`) and write your prompt to `private/prompt.txt`, for example "List the technical requirements and action items as a JSON object." Set the variables in your shell or secret manager (the script does not load `.env` files), then run:

```sh
python3 main.py    # Windows: py -3.12 main.py
```

On Windows, restrict the folder with an ACL; the script cannot check this.

| Variable | Meaning |
| --- | --- |
| `BOTA_API_BASE_URL` | HTTPS URL ending in `/v1` (HTTP only on localhost). |
| `BOTA_API_KEY` | `sk_test_*`, `sk_live_*` or `rk_*` project key. |
| `BOTA_PROJECT_ID` | Expected project. |
| `BOTA_END_USER_ID` | Owner of the recording, `eu_*`. |
| `BOTA_RECORDING_ID` | Source recording, `rec_*`. |
| `BOTA_TRANSCRIPTION_ID` | Completed transcription of it, `txn_*`. |
| `BOTA_PROMPT_PATH` | UTF-8 file, not a symlink. At least 10 characters, at most 10,000 (some, like emoji, count twice). |
| `SUMMARY_STATE_PATH` | Journal file, for example `private/summary.sqlite`. The folder must exist. |
| `BOTA_SUMMARY_PROVIDER` | Optional: `gemini`, `openai` or `claude`. Empty uses the API default. |
| `BOTA_SUMMARY_ID` | Optional, only for recovery (see below). |

## Result

It prints `summary_id`, `status` and `output` (its shape depends on your prompt).

## Good to know

- Each summary can cost money. Check that automatic summarization or another process is not already doing the same work.
- The journal saves the intent before the only POST. With a saved summary ID, running again only reads. The script waits up to 5 minutes, checking every 2 seconds; a timeout does not cancel the job.
- After an unclear failure (no saved ID), find out whether the summary exists. If it does, set `BOTA_SUMMARY_ID` to its `sum_*` ID and run again. Do not delete the journal or use a new path to retry: that can start a second paid job or replace an earlier result.
- Keep the journal and its `*.sqlite-*` files, and keep the same settings and exact prompt bytes. A change is rejected. You can rotate the key.
- The output can quote private content. Use recordings you have consent for, keep the output private, do not execute it, and check its claims.

**Tested:** syntax check only. No automated tests. Not run against the live API.
