# Connect to a device from a desktop app (Electron)

A small desktop app for Windows, macOS and Linux: search for a Bota device, choose it
from a list, check its serial number, read its status and disconnect. Bota has no
separate SDK for Electron. The app uses the web SDK,
[`@bota.dev/web-app-sdk`](https://docs.bota.dev/api-reference/client-sdks) 2.0.0-beta.27
(beta). Copy [main.mjs](main.mjs), [preload.cjs](preload.cjs) and [page/](page/).

## Run

You need Node.js 22.23.2+, a computer with Bluetooth and a Bota device. No backend, API
key or settings.

```sh
npm ci
npm start
```

The first start downloads Electron. Type the exact serial number printed on the device,
click **Search**, and choose your device. Then **Read status** and **Disconnect**.

## Result

`Connected to <serial>.`, then battery, state, storage, waiting recordings and firmware.

## What Electron needs

A browser does these things for you. In Electron your app does them, in `main.mjs`:

- **Show the list of devices.** Electron sends the devices it finds to
  `select-bluetooth-device`. Without a handler, no device is chosen.
- **Serve the page from its own address.** The SDK's modules do not load from a
  `file://` page, so the app uses `app://bota/`.
- **Allow WebAssembly** in the content security policy: `'wasm-unsafe-eval'`.
- **Answer pairing requests** on Windows and Linux. The app asks the user first.
- **Turn on Web Bluetooth on Linux**, where it is off by default.

## Good to know

- The SDK rejects a device with another serial number. The name in the list is only a
  hint, and some devices show only an address.
- The SDK has no event for a lost connection, so the page looks every 500 ms.
- Close other apps that use the device.
- Keep your Bota API key out of the app. Anyone can read the files of a desktop app.
- When you package the app for macOS, add `NSBluetoothAlwaysUsageDescription` to its
  `Info.plist`.

**Tested:** `npm test` starts the real app and connects it to a device that Chromium
simulates: connect, status, disconnect, wrong serial number, cancel and lost connection.
CI runs this on Windows, macOS and Linux. Not tried with a real device, so pairing is not
tested.
