# Bota Example Backend

> **Legacy example: the device binding flow is retired.** It expects a plaintext
> device token, which [Bind Device](https://docs.bota.dev/api-reference/devices/bind)
> no longer returns. Do not copy this flow into a new app. Start from the
> [current examples](../../README.md#start-with-bota-recordings) instead.

Small customer-owned backend for the mobile SDK example. It keeps your Bota API key on the server and exposes mobile-friendly routes for device provisioning and recording upload.

## Run

```bash
cp .env.example .env
npm install
npm run dev
```

Set `BOTA_END_USER_ID` to the test end user that should own demo devices and recordings.
