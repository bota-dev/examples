# Connect to a device with Swift

A small SwiftUI app for iOS and macOS: scan, pick a device, check its serial number,
read battery and storage status, and disconnect. It uses the
[Bota App SDK](https://docs.bota.dev/api-reference/client-sdks) 2.0.0-beta.27 (beta)
from Swift Package Manager. Copy
[ConnectModel.swift](Sources/BotaConnect/ConnectModel.swift) and
[App.swift](Sources/BotaConnect/App.swift).

## Run

You need a Mac with Xcode (Swift 6), a Bota device, and either an iPhone or iPad with
iOS 15+ or a Mac with macOS 13+. No backend or API key. There are no settings.

On iPhone or iPad:

```sh
open ios/BotaConnect.xcodeproj
```

Choose the **BotaConnect** scheme, your device and your signing team, then run. Change
the bundle ID if your team needs another one. A simulator has no Bluetooth.

On macOS:

```sh
bash build.sh
open BotaConnect.app
```

Run the app bundle, not the bare binary, so macOS can ask for Bluetooth permission.

Type the exact serial number printed on the device, tap **Scan for 10 seconds**, then
tap your device.

## Result

The app shows the verified serial number, firmware version and MTU. **Read status**
shows battery, storage and the number of pending recordings.

## Good to know

- The SDK checks the serial number and rejects a wrong one. The name in the scan list
  is only a hint.
- If you denied Bluetooth, allow it in Settings (System Settings on a Mac). Then return
  to the app; on a Mac, reopen it.
- The app works only in the foreground. When you leave it, it disconnects. It does not
  reconnect by itself.
- If it says that disconnect or cleanup failed, close the app before you connect again.
- When you copy the code, add the Bluetooth usage description to your `Info.plist`.
- If you see an error about Bluetooth security support, update the device firmware.

**Tested:** unit tests with a fake device, a macOS build and unsigned iOS builds in CI.
Not tried with a real device on iOS or macOS.
