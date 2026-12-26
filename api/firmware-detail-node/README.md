# Inspect one firmware release (Node.js)

Print the version, sizes and SHA-256 hashes of one published firmware release. Use it to check a release before you act on it. It makes one [get firmware release](https://docs.bota.dev/api-reference/firmware/get) call and changes nothing. Copy `index.mjs`.

## Run

You need Node.js 22.23.2 or newer, a server-side API key with `devices:read`, and the ID of a published release.

```sh
npm ci
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
# Fill in .env
npm start
```

| Setting | Value |
| --- | --- |
| `BOTA_API_BASE_URL` | API address ending in `/v1`. HTTPS only. |
| `BOTA_API_KEY` | Project key with `devices:read`. |
| `BOTA_PROJECT_ID` | Your project (`proj_...`). |
| `BOTA_FIRMWARE_RELEASE_ID` | Release to read (`fw_...`). |

## Result

It prints JSON with `declared_metadata_only: true` and a `release` object: `id`, `version`, `is_released`, `bin_sha256`, `bin_file_size_bytes`, `ufw_sha256`, `ufw_file_size_bytes`, and `release_sequence` with `allow_downgrade` when the API returns them.

## Good to know

- The hashes and sizes are what the API declares. The script downloads no file and checks no signature.
- A readable release does not prove that it fits your device model or that you may install it.
- The response may not name a project. Then only your API key decides the project, so check that the key belongs to the project you expect.
- It fails if the release is not published, or if a hash or size for BIN or UFW is missing.
- One request, 10 second timeout, 1 MiB response limit, no retries.
- Keep the key on the server.

**Tested:** CI runs install and a syntax check only. Not run against the live API.
