# Read a Bota recording catalog with Swift

A small SwiftUI app for iOS and macOS that connects to your Bota device and lists the
recordings that wait on it: ID, start time, duration and size. It does not download,
upload or delete audio. It uses the
[Bota App SDK](https://docs.bota.dev/api-reference/client-sdks) 2.0.0-beta.27 (beta).
Copy [CatalogModel.swift](Sources/BotaCatalog/CatalogModel.swift) and
[App.swift](Sources/BotaCatalog/App.swift).

## Run

You need a Mac with Xcode (Swift 6), an iPhone or iPad with iOS 15+ or a Mac with
macOS 13+, and a Bota device that your own application has already paired. No backend
or API key. There are no settings.

On iPhone or iPad:

```sh
open ios/BotaCatalog.xcodeproj
```

Choose the **BotaCatalog** scheme, your device and your signing team, then run. Change
the bundle ID if your team needs another one. A simulator has no Bluetooth.

On macOS:

```sh
bash build.sh
open BotaCatalog.app
```

Type the exact serial number, **Scan for 10 seconds**, tap your device, then tap
**Refresh catalog**. Tap **Enable Bluetooth** to start again after a disconnect.

## Result

A list of pending recordings, each marked **Legacy catalog** or **Encrypted v2
catalog**, or `No pending recordings reported in this snapshot.` The list stays in
memory only.

## Good to know

- Each refresh reads the pairing state first. Only `paired` continues. The app never
  pairs a device.
- Do not use the connection's `isProvisioned` value for this check. Use
  `controls.readPairingState`.
- `paired` does not prove who owns the device in your backend.
- **Legacy** does not mean that the audio is not encrypted.
- An empty list does not prove that older recordings were uploaded or deleted.
- The app works only in the foreground. If it says that cleanup failed, close it before
  you connect again.
- If the system does not report a lost connection, old data can stay on the screen.
- If you see an error about Bluetooth security support, update the device firmware.

**Tested:** unit tests with a fake device, a macOS build and unsigned iOS builds in CI.
Not tried with a real device on iOS or macOS.
