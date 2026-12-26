# Export completed transcription text (Python)

Save the `full_text` of a completed transcription as a `.txt` file. It uses [get recording](https://docs.bota.dev/api-reference/recordings/get) to check the owner and [get transcription](https://docs.bota.dev/api-reference/ai/transcriptions/get) to read the text. It only reads from the API. Copy `main.py`.

## Run

You need Python 3.12 or newer (no packages), a server-side API key with `recordings:read` and `transcriptions:read`, and a completed transcription. The script does **not** load `.env` files; set environment variables.

```sh
mkdir -m 700 exports
export BOTA_API_BASE_URL='https://api.bota.dev/v1'
export BOTA_API_KEY='YOUR_SERVER_KEY'
export BOTA_PROJECT_ID='YOUR_PROJECT_ID'
export BOTA_END_USER_ID='YOUR_END_USER_ID'
export BOTA_RECORDING_ID='YOUR_RECORDING_ID'
export BOTA_TRANSCRIPTION_ID='YOUR_TRANSCRIPTION_ID'
export OUTPUT_PATH='exports/transcription.txt'
python3 main.py
```

On PowerShell, use `$env:NAME='value'` and `python main.py`.

| Setting | Value |
| --- | --- |
| `BOTA_API_BASE_URL` | API address ending in `/v1`. HTTPS, or HTTP on localhost only. |
| `BOTA_API_KEY` | Project key with both read scopes. |
| `BOTA_PROJECT_ID` | Your project. Compared with `project_id` when the API returns it. |
| `BOTA_END_USER_ID` | End user (`eu_...`) who must own the recording. |
| `BOTA_RECORDING_ID` | Source recording (`rec_...`). |
| `BOTA_TRANSCRIPTION_ID` | Completed transcription (`txn_...`) of that recording. |
| `OUTPUT_PATH` | New `.txt` file in an existing private directory. |

## Result

It prints `Exported completed transcription text to OUTPUT_PATH.` The file holds only the text, unchanged, as UTF-8.

## Good to know

- The file may hold personal data. Use content you have consent to use. `.env`, `.txt`, partial files and `exports/` are ignored by Git.
- On Linux and macOS the output directory must have no group or other access (`0700`). On Windows, check yourself that the directory is private.
- It never overwrites a file. The filesystem must support hard links. A crash can leave a `.partial` file with transcript text.
- An empty text gives an empty file.
- Limits of this example: 1 MiB per API response and output, 30 seconds in total, no retries.
- If the API omits `project_id`, only your API key decides which project is read.
- In a multi-user app, take the IDs and owner from the signed-in user. Keep the key on the server.

**Tested:** CI runs a syntax check only. Not run against the live API.
