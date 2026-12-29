# Connect to a device with React Native

Scan, pick a device, compare its serial number with the one you type, read its status
and disconnect. It uses the [Bota App SDK](https://docs.bota.dev/api-reference/client-sdks)
(`@bota.dev/react-native-app-sdk` 2.0.0-beta.28, beta). Copy [App.tsx](App.tsx) and
[identity.ts](identity.ts).

[Browse the 19 TypeScript scenarios](SCENARIOS.md) for binding, recording,
transfers, firmware and diagnostics. The additional functions compile with the
sample. Use the host callbacks in the guide to integrate them. See
[marked recording transfer](SCENARIOS.md#marked-recordings) for the BLE-controlled
route and [offline handover](SCENARIOS.md#offline-handover) for delayed delivery
of an ordinary recording.

For **Wi-Fi setup**, use the [binding app and backend](../../end-to-end/device-binding/README.md#wi-fi-setup).
It creates the secure JavaScript runtime and delivers the signed country configuration.
This smaller app uses the default client for discovery and status only.

## Run

You need Node.js 22.23.2+, a Bota device, and Android Studio with JDK 17 or a Mac with
**Xcode 26.6** (Xcode 26.3 does not compile this Expo version). Android 8 (API 26) or
iOS 16.4 is the minimum. Expo Go does not work, because the SDK has native code. No
backend, API key or settings.

```sh
npm ci
npm run android   # or: npm run ios
```

Keep npm install scripts on. They check the patched build tools in `vendor/`; see
[dependency security](../../DEPENDENCY_SECURITY.md).

Type the exact serial number printed on the device, **Scan for 10 seconds**, then tap
**Connect and verify serial**.

## Result

`Verified serial: <serial>`. **Read status** shows the device status as JSON. If the
serial does not match, the app disconnects.

## Good to know

- `identity.ts` does the serial check. Keep it when you copy the code. Device names are
  only hints.
- Android asks for Bluetooth permission (location on Android 11 and older). If you
  denied it, reopen the app, or allow it in system settings.
- If you see an error about Bluetooth security support, update the device firmware.
- Close other apps that use the device. The app does not reconnect by itself.
- A debug APK needs Metro. For a USB phone, run
  `adb reverse tcp:8081 tcp:8081`. If install stalls, use
  `adb install --no-streaming -r <apk>`.
- On Windows, if the phone cannot reach Metro, start it with
  `NODE_OPTIONS=--dns-result-order=ipv4first`.
- `npm run export:ios` needs more memory: set
  `NODE_OPTIONS=--max-old-space-size=4096`.
- Rebuild the native app after you change the SDK version.

**Tested on beta.28:** type checking and unit tests. CI builds the Android APK
and iOS simulator app. An earlier SDK version passed connect, status and
reconnect on one Android phone with a Bota Pin. No iPhone test.
