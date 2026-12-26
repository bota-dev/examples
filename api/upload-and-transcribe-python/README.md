# Upload and transcribe (Python)

Upload a local audio file, wait until the server has verified it, transcribe it and print the text. No device is needed. See [Create Recording](https://docs.bota.dev/api-reference/recordings/create), [Complete Upload](https://docs.bota.dev/api-reference/uploads/complete) and [Create Transcription](https://docs.bota.dev/api-reference/ai/transcriptions/create). Copy [`main.py`](main.py).

## Run

You need Python 3.12 or newer (no packages), a test project, an existing end user in it, and a test secret key. Turn off automatic transcription and other automatic processing for that end user; the script does not check it.

```sh
cd api/upload-and-transcribe-python
cp config.example.json config.json   # PowerShell: Copy-Item config.example.json config.json
# edit config.json
python3 main.py sample.wav > transcript.json
```

Settings are read from `config.json` (or another file given with `--config`):

| Setting | Meaning |
| --- | --- |
| `api_base_url` | HTTPS URL ending in `/v1`. `https://api.bota.dev/v1` is production. |
| `api_key` | Server-only API key. |
| `end_user_id` | Existing test end user (`eu_...`). |

Audio must be WAV, MP3, M4A, OGG, Opus, FLAC, WebM or AAC, at most 25 MiB (a limit of this example).

## Result

JSON with `recording_id`, `transcription_id` and `text`. Progress and IDs go to stderr. A failure exits with a non-zero code. Your audio file is not changed.

## Good to know

- Each run creates a new recording and transcription, and can cost money. There is no resume.
- A timeout or lost response does not mean nothing was created. Before you run again, check the printed IDs and recordings named `Python API example <time>`.
- `config.json` holds your key and `transcript.json` holds the transcript. Git ignores both, but only `.wav` and `.mp3` audio files.
- Each polling stage stops after 5 minutes (a request already running can add up to 30 seconds). The cloud job may still run.
- Nothing is deleted. Remove test recordings yourself.

**Tested:** offline tests with `python3 -m unittest -v`. One live run with a short synthetic WAV file passed; other formats were not run live.
