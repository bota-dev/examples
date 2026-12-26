# Export transcription segments as HTML (Python)

Saves the timed segments of one completed transcription as a private HTML page without scripts. It only reads. See [Get Transcription](https://docs.bota.dev/api-reference/ai/transcriptions/get). Copy [`main.py`](main.py).

## Run

You need Python 3.12 or newer, a server-side project key with `recordings:read` and `transcriptions:read`, and a completed transcription with segments. There is nothing to install.

The output folder must exist and be private (`mkdir -m 700 exports`). On Linux and macOS, each parent folder must belong to you or root, must not be writable by others and must not be a symlink (so not under `/tmp`). On Windows, set private ACLs yourself. Set the variables in your shell or secret manager (the script does not load `.env` files), then run:

```sh
python3 main.py    # Windows: py -3.12 main.py
```

| Variable | Meaning |
| --- | --- |
| `BOTA_API_BASE_URL` | HTTPS URL ending in `/v1`. |
| `BOTA_API_KEY` | Secret or restricted project key. |
| `BOTA_PROJECT_ID` | Expected `proj_` ID. |
| `BOTA_END_USER_ID` | Owner of the recording, `eu_`. |
| `BOTA_RECORDING_ID` | Source recording, `rec_`. |
| `BOTA_TRANSCRIPTION_ID` | Completed transcription of it, `txn_`. |
| `OUTPUT_PATH` | New `.html` file in the private folder. |

## Result

The page is a numbered list with start and end seconds, the speaker (if given) and the text of each segment. The script prints `segment_count` and a few status flags.

## Good to know

- The transcript is private data. Use recordings you have consent for, and protect the file.
- All transcript values are HTML-escaped. They can still be wrong or misleading, and hidden direction characters can change how text looks.
- No segments gives a page that says `No supplied segments.` A missing segment list is an error; `full_text` is not used.
- An existing file is never overwritten. A crash can leave a `.partial` file, and a cleanup error can come after the file was saved. Check the folder before you retry.
- Limits: 20,000 segments, 4 MiB of text, an 8 MiB file, 60 seconds. No retry.

**Tested:** syntax check only. No automated tests. Not run against the live API or in a browser.
