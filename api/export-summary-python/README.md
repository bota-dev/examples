# Export completed summary JSON (Python)

Saves the structured `output` of one completed summary to a local JSON file, after checking the chain recording, transcription, summary. It only reads. See [Get Summary](https://docs.bota.dev/api-reference/ai/summaries/get). Copy [`main.py`](main.py).

## Run

You need Python 3.12 or newer, a server-side project key with `recordings:read`, `transcriptions:read` and `summaries:read`, and a completed summary. There is nothing to install.

Create a private output folder (`mkdir -m 700 exports`; on Windows, set a private ACL). Set the variables in your shell or secret manager (the script does not load `.env` files), then run:

```sh
python3 main.py    # Windows: py -3.12 main.py
```

| Variable | Meaning |
| --- | --- |
| `BOTA_API_BASE_URL` | URL ending in `/v1`. HTTPS, or HTTP on localhost. |
| `BOTA_API_KEY` | `sk_test_*`, `sk_live_*` or `rk_*` project key. |
| `BOTA_PROJECT_ID` | Expected project. |
| `BOTA_END_USER_ID` | Owner of the recording, `eu_*`. |
| `BOTA_RECORDING_ID` | Source recording, `rec_*`. |
| `BOTA_TRANSCRIPTION_ID` | Completed transcription of it, `txn_*`. |
| `BOTA_SUMMARY_ID` | Completed summary of that transcription, `sum_*`. |
| `OUTPUT_PATH` | New file in the private folder, for example `exports/summary.json`. |

## Result

The file holds `summary_id`, `project_id`, `transcription_id`, `recording_id`, `status` and `output`. The shape of `output` depends on the summary template. The script prints `Exported completed summary JSON to OUTPUT_PATH.`

## Good to know

- The output can contain personal data and model errors. Treat it as untrusted: do not execute it or show it as HTML.
- Keep the file and your key private. `.gitignore` covers `exports/`, not other folders.
- An existing file is never overwritten. The disk must support hard links.
- A crash can leave a `.partial` file, and a cleanup error can come after the file was saved. Check the folder before you retry.
- There is no retry. Limits: 30 seconds and a 2 MiB file.

**Tested:** syntax check only. No automated tests. Not run against the live API.
