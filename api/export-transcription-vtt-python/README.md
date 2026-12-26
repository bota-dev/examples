# Export transcription as WebVTT (Python)

Turn a completed transcription into a WebVTT subtitle file. It uses [get recording](https://docs.bota.dev/api-reference/recordings/get) to check the owner and [get transcription](https://docs.bota.dev/api-reference/ai/transcriptions/get) to read the timed segments. It only reads from the API. Copy `main.py`.

## Run

You need Python 3.12 or newer (no packages), a server-side API key with `recordings:read` and `transcriptions:read`, and a completed transcription with timed segments. The script does **not** load `.env` files; set environment variables.

```sh
mkdir -m 700 exports
export BOTA_API_BASE_URL='https://api.bota.dev/v1'
export BOTA_API_KEY='YOUR_SERVER_KEY'
export BOTA_PROJECT_ID='YOUR_PROJECT_ID'
export BOTA_END_USER_ID='YOUR_END_USER_ID'
export BOTA_RECORDING_ID='YOUR_RECORDING_ID'
export BOTA_TRANSCRIPTION_ID='YOUR_TRANSCRIPTION_ID'
export OUTPUT_PATH='exports/transcription.vtt'
python3 main.py
```

On PowerShell, use `$env:NAME='value'` and `python main.py`.

| Setting | Value |
| --- | --- |
| `BOTA_API_BASE_URL` | API address ending in `/v1`. HTTPS only. |
| `BOTA_API_KEY` | Project key with both read scopes. |
| `BOTA_PROJECT_ID` | Your project (`proj_...`). Compared with `project_id` when the API returns it. |
| `BOTA_END_USER_ID` | End user (`eu_...`) who must own the recording. |
| `BOTA_RECORDING_ID` | Source recording (`rec_...`). |
| `BOTA_TRANSCRIPTION_ID` | Completed transcription (`txn_...`) of that recording. |
| `OUTPUT_PATH` | New `.vtt` file in an existing private directory, without `..`. |

## Result

It prints `Exported N WebVTT cues to OUTPUT_PATH.` and writes:

```text
WEBVTT

1
00:00:00.000 --> 00:00:02.500
Hello, thanks for joining us today.
```

## Good to know

- The file holds transcript text, which may be personal data. Use content you have consent to use. `.env`, `exports/`, `.vtt` and `.partial` files are ignored by Git.
- On Linux and macOS the output directory must be yours with mode `0700`, and no parent may be a symlink or writable by others. On Windows, set private permissions yourself before you run.
- It never overwrites a file. The filesystem must support hard links. A crash can leave a `.partial` file with transcript text.
- Each cue is one line. `&`, `<` and `>` are escaped. Speaker names are left out.
- Segments must be in start order, and each must end after it starts.
- Limits of this example: 1 to 5,000 segments, 10,000 characters per segment, 2 MiB per API response, 4 MiB output, 40 seconds in total. No retries.
- In a multi-user app, take the IDs and owner from the signed-in user.

**Tested:** CI runs unit tests with fake API responses on Linux and Windows. Not run against the live API or in a video player.
