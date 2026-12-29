#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

# Build the SDK and its companion SwiftUI panel from the same trusted checkout.
# The normal Swift package, release app and Package.resolved stay untouched.
sdk="$(cd "${1:?Pass the path to your app-sdk checkout}" && pwd)"
panel="$sdk/tests/conformance/apple-consumer/Preview"
if [[ ! -f "$panel/WiFiPreview.swift" ]]; then
  printf '%s\n' 'This SDK checkout does not contain the SwiftUI preview.' >&2
  exit 1
fi
work="$PWD/.build/local-preview"
(cd "$sdk" && cargo build --locked -p bota-device-sdk-ffi --target-dir "$sdk/target")
mkdir -p "$work/App" "$work/lib"
ln -sfn "$sdk/platforms/apple/Sources/BotaAppSDK" "$work/BotaAppSDK"
ln -sfn "$sdk/bindings/device-sdk-ffi/include" "$work/BotaDeviceSDKC"
ln -sfn "$sdk/target/debug/libbota_device_sdk_ffi.a" "$work/lib/"
ln -sfn "$PWD"/Sources/BotaConnect/*.swift "$panel/WiFiPreview.swift" "$work/App/"
ln -sfn "$PWD/Tests/BotaConnectTests" "$work/Tests"
cp "$panel/Package.swift" "$work/Package.swift"
swift test --package-path "$work" -j 4 -Xlinker -L"$work/lib"
binary="$(swift build --package-path "$work" --show-bin-path)/BotaConnect"
app=.build/BotaConnectPreview.app
mkdir -p "$app/Contents/MacOS"
cp "$binary" "$app/Contents/MacOS/"
cp Info.plist "$app/Contents/Info.plist"
plutil -replace CFBundleIdentifier -string dev.bota.examples.connect.preview "$app/Contents/Info.plist"
codesign --force --sign - "$app"
codesign --verify "$app"
printf '%s\n' "Built $app. Run: open $app"
