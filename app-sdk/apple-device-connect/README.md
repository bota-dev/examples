# Connect to a device with Swift

This SwiftUI app for iOS and macOS verifies a device by serial number, reads battery,
storage and Wi-Fi status, and asks the device to scan for networks. It uses the
[Bota App SDK](https://docs.bota.dev/api-reference/client-sdks) 2.0.0-beta.28 (beta)
from Swift Package Manager. Copy
[ConnectModel.swift](Sources/BotaConnect/ConnectModel.swift) and
[App.swift](Sources/BotaConnect/App.swift).

See [Swift integration scenarios](SCENARIOS.md) for copyable pairing, reconnect,
recording, encrypted upload, firmware, settings and diagnostics methods.
The guide distinguishes published Swift APIs from local previews.

## Run

You need a Mac with Xcode (Swift 6), a Bota device, and either an iPhone or iPad with
iOS 15+ or a Mac with macOS 13+. The default build needs no backend or API key.

On iPhone or iPad:

```sh
open ios/BotaConnect.xcodeproj
```

Choose the **BotaConnect** scheme, your device and your signing team, then run. Change
the bundle ID if your team needs another one. A simulator has no Bluetooth.

On macOS:

```sh
swift test
bash build.sh
open BotaConnect.app
```

Run the app bundle, not the bare binary, so macOS can ask for Bluetooth permission.

Type the exact serial number printed on the device, tap **Scan for 10 seconds**, then
tap your device. For an already paired device, tap **Read Wi-Fi status**. After you
have confirmed country delivery during setup, select the checkbox and tap **Scan
Wi-Fi on device**.

### Optional local SDK preview for Wi-Fi setup

This macOS preview requires a matching App SDK source checkout that contains
`tests/conformance/apple-consumer/Preview/WiFiPreview.swift`, Swift 6 and Rust
via rustup. The source-only APIs are **unreleased**. The ordinary SwiftPM and Xcode
builds above stay on beta.28.

1. Use an already paired device. Run the [device binding backend](../../end-to-end/device-binding/README.md#run-the-backend)
   on this Mac at `http://127.0.0.1:8788` for the same user. Disconnect Bluetooth
   in any other app. Keep the pairing.
2. Build the SDK and preview together.

   ```sh
   bash build-preview.sh /path/to/app-sdk
   open .build/BotaConnectPreview.app
   ```

3. Connect by serial number and enter the backend's `APP_ACCESS_TOKEN`. Keep
   the Bota API key on the server. Select **Open Wi-Fi setup**. The app checks
   the signed-in user's binding and synchronizes the signed country.
4. Select **Scan Wi-Fi**, enter the network name and password, then select
   **Join Wi-Fi**. For an existing profile use **Join saved**. Check
   **Read Wi-Fi status** for association. **Disconnect Wi-Fi** keeps the pairing.
5. Select **List saved networks** on supported firmware. Only a removable personal
   profile offers **Forget…**. Confirm the exact entry and list again.

The same preview target compiles the Swift methods for [pause and resume](SCENARIOS.md#recording-controls),
[Bluetooth firmware updates](SCENARIOS.md#firmware-update) and [local Wi-Fi transfer](SCENARIOS.md#local-wi-fi-transfer).
Local transfer requires an iOS app with Hotspot Configuration and local network access.
[RecordingExamples.swift](Sources/BotaConnect/RecordingExamples.swift#L131) covers
both retained Bluetooth for marked recordings and the optional ordinary-recording
handover pilot. The latter needs a qualified device and an authenticated upload
backend. These methods do not run on launch.

The SwiftUI panel in the SDK checkout uses the following calls. Your app supplies
authenticated HTTP and a check for changes to the current account and binding.
Create a new session after each verified Bluetooth connection.

```swift
let session = try await client.wifi.setupSession(
    device, deviceID: owner.device_id, bindingGeneration: owner.binding_generation,
    post: proxy.post, isCurrent: proxy.isCurrent
)
defer { session.close() }
// After first pairing use session.onBound(fullConfirmationJSON) here instead.
try await session.onReconnect()
let networks = try await session.scan()
let result = try await session.connect(ssid: ssid, password: password)
let status = try await session.status()
```

Scanning can continue offline if firmware allows it. Joining a new or saved
network requires a successful country write before the SDK asks for a fresh
grant. The Wi-Fi password stays between the app and device. See
`tests/conformance/apple-consumer/Sources/AppleConsumer/WiFiSetup.swift` in
the SDK checkout for confirmation and heartbeat handling.

## Result

The app shows the verified serial number, firmware version and MTU. **Read status**
shows battery, storage and the number of pending recordings. Wi-Fi status and the
number of networks come from the device. Neither confirms which country it applied.

## Good to know

- **Wi-Fi setup** requires a signed project country and a separate grant for the
  network credentials. The published Swift beta.28 supports status and scanning.
  Tap **Disconnect for Wi-Fi setup**, use the [Swift preview](#optional-local-sdk-preview-for-wi-fi-setup),
  then disconnect the preview and reconnect here to check status.
  This releases Bluetooth without unpairing the device.
- The SDK checks the serial number and rejects a wrong one. The name in the scan list
  is only a hint.
- If you denied Bluetooth, allow it in Settings (System Settings on a Mac). Then return
  to the app; on a Mac, reopen it.
- The app works only in the foreground. When you leave it, it disconnects. It does not
  reconnect by itself.
- If it says that disconnect or cleanup failed, close the app before you connect again.
- When you copy the code, add the Bluetooth usage description to your `Info.plist`.
- If you see an error about Bluetooth security support, update the device firmware.

**Tested:** Swift unit tests with a fake device and macOS builds of the default app and local preview. The Wi-Fi
changes still need iOS builds and tests with a real device on iOS and macOS.
