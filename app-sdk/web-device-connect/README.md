# Connect to a device from the browser

A web page that connects to your Bota device over Web Bluetooth, checks its serial
number, reads its status and disconnects. It uses
[`@bota.dev/web-app-sdk`](https://docs.bota.dev/api-reference/client-sdks)
2.0.0-beta.19 (beta). Copy [page.ts](page.ts), [main.ts](main.ts) and the elements in
[index.html](index.html).

## Run

You need Node.js 22.23.2+, a desktop Chromium browser (Chrome or Edge) and a Bota
device. No backend, API key or settings.

```sh
npm ci
npm start
```

Open the URL that Vite prints. Type the exact serial number printed on the device,
click **Connect**, and pick the device in the browser's list. Then **Read status** and
**Disconnect**.

## Result

The page shows the connected device and, after **Read status**, the device status as
JSON.

## Good to know

- Web Bluetooth needs HTTPS or localhost. Safari, Firefox and HTTP addresses on your
  local network do not work.
- The device firmware must offer the Bota Identity service (`0008`), because browsers
  block the standard serial number characteristic.
- Start `connect` directly from the click. If you wait for a request first, the browser
  can refuse to open the device list.
- The SDK has no connection event, so the page checks `connectedDevice` every 250 ms. A
  background tab can notice a lost connection late.
- After a lost connection, click **Connect** again. After you leave the page, reload it.
- Close other apps that use the device.

**Tested:** unit tests with a fake SDK and browser, type check and build in CI. Not tried
with a real browser and device.
