# Search transcript excerpts (Python)

Search one end user's transcripts and print matching excerpts with timestamps, so you can quote them or jump to that point in the audio. See [Search Recordings](https://docs.bota.dev/api-reference/recordings/search). Copy [`main.py`](main.py).

## Run

You need Python 3.12 or newer, a project API key with `recordings:read`, and recordings with completed transcriptions that are indexed for search. No packages to install. The script does not load `.env` files.

```sh
cd api/search-transcripts-python
export BOTA_API_BASE_URL=https://api.bota.dev/v1
export BOTA_API_KEY=sk_test_...   # your key
export BOTA_END_USER_ID=eu_...
export BOTA_QUERY='What was agreed about the budget?'
python3 main.py > results.json
```

In PowerShell, set the variables with `$env:NAME`.

| Setting | Meaning |
| --- | --- |
| `BOTA_API_BASE_URL` | API URL ending in `/v1`. HTTP is allowed only for localhost. |
| `BOTA_API_KEY` | Project API key. Keep it on the server. |
| `BOTA_END_USER_ID` | End user to search. |
| `BOTA_QUERY` | Search text, 1 to 1000 characters. |
| `BOTA_LIMIT` | Optional. 1 to 50 results, default 8. |
| `BOTA_RECORDING_IDS` | Optional. Up to 500 comma-separated `rec_...` IDs to search only these. |

## Result

`{"results": [...]}`. Each result has `chunk_id`, `recording_id`, `transcription_id`, `chunk_text`, `speaker`, `start_ms`, `end_ms`, `recorded_at` and `score`. The script first checks that every recording belongs to the end user. The exit code is 0 on success, even with no results, and 1 on failure.

## Good to know

- Each search can cost money, because your query goes to the project's embedding provider. This is also true after a timeout or a failed check. The script does not retry.
- A `sk_test_*` key does not by itself stop provider costs. Use a separate test project.
- Empty results can mean that indexing is not finished or is turned off (`processing.auto_embedding.enabled`). The script does not start indexing.
- `results.json` can contain private text. It is ignored by Git; other file names are not.
- In your app, take the end user ID from your own authentication, not from the client.
- The time limit is 30 seconds, but DNS and connection setup can take longer. A response over 1 MiB fails.

**Tested:** syntax check only. Not run against the live API.
