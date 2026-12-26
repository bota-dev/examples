# Export transcription subtitles (Node.js)

Turn a completed transcription into an SRT subtitle file. It uses [get recording](https://docs.bota.dev/api-reference/recordings/get) to check the owner, then [get transcription](https://docs.bota.dev/api-reference/ai/transcriptions/get) to read the timed segments. It only reads from the API. Copy `index.mjs`.

## Run

You need Node.js 22.23.2 or newer, a server-side API key with `recordings:read` and `transcriptions:read`, and a completed transcription with timed segments.

```sh
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
# Fill in .env
npm start
```

| Setting | Value |
| --- | --- |
| `BOTA_API_BASE_URL` | API address ending in `/v1`. HTTPS, or HTTP on localhost only. |
| `BOTA_API_KEY` | Project key with both read scopes. |
| `BOTA_END_USER_ID` | End user (`eu_...`) who must own the recording. |
| `BOTA_RECORDING_ID` | Source recording (`rec_...`). |
| `BOTA_TRANSCRIPTION_ID` | Completed transcription (`txn_...`) of that recording. |
| `OUTPUT_PATH` | New file in an existing directory, for example `transcription.srt`. |

## Result

It prints `Exported N subtitle cues to OUTPUT_PATH.` and writes UTF-8 SRT:

```text
1
00:00:00,000 --> 00:00:02,500
Hello, thanks for joining us today.
```

## Good to know

- The file holds transcript text, which may be personal data. Use content you have consent to use. `.env`, `.srt` and `.partial` files are ignored by Git; other extensions are not.
- It never overwrites a file. The filesystem must support hard links. A crash can leave a `.partial` file with transcript text.
- Each cue is one line. Speaker names are left out. `&`, `<` and `>` are escaped. Test the file in your video player.
- Limits of this example: 1 to 5,000 segments, 10,000 characters per segment, 1 MiB per API response, 30 seconds in total. Blank segments are rejected. No retries.
- In a multi-user app, take the IDs and owner from the signed-in user, not from client input. Keep the key on the server.

**Tested:** CI runs install and a syntax check only. Not run against the live API or in a subtitle player.
