set -euxo pipefail
out=$RUNNER_TEMP/shots; mkdir -p "$out"; root=$GITHUB_WORKSPACE; rc=$root/end-to-end/recording-control
xcrun simctl list devices available | grep -i watch | head
id=$(xcrun simctl list devices available -j | python3 -c "import json,sys; d=json.load(sys.stdin)['devices']; print([x['udid'] for k in sorted(d) if 'watchOS' in k for x in d[k]][-1])")
xcrun simctl boot "$id"; xcrun simctl bootstatus "$id" -b
app=$RUNNER_TEMP/watch/Build/Products/Debug-watchsimulator/RecordingControl.app
xcrun simctl install "$id" "$app"; xcrun simctl launch "$id" dev.bota.examples.recording.watchkitapp; sleep 12
xcrun simctl io "$id" screenshot "$out/sample.png"
openssl req -x509 -newkey rsa:2048 -nodes -keyout "$RUNNER_TEMP/k.pem" -out "$RUNNER_TEMP/c.pem" -days 2 -subj /CN=127.0.0.1 -addext "subjectAltName=IP:127.0.0.1" -addext "extendedKeyUsage=serverAuth"
xcrun simctl keychain "$id" add-root-cert "$RUNNER_TEMP/c.pem"
token=$(printf 'a%.0s' {1..32})
(node "$root/tmp-sim/fake.mjs" &)
(cd "$rc/backend"; BOTA_API_BASE_URL=http://127.0.0.1:18999/v1 BOTA_API_KEY=sk_test_x BOTA_END_USER_ID=eu_me APP_ACCESS_TOKEN=$token TLS_CERT_FILE=$RUNNER_TEMP/c.pem TLS_KEY_FILE=$RUNNER_TEMP/k.pem node server.mjs &) ; sleep 2
printf 'BACKEND_HOST = 127.0.0.1:8789\nAPP_ACCESS_TOKEN = %s\n' "$token" > "$rc/watch/Local.xcconfig"
cd "$rc/watch"; xcodebuild -quiet -project RecordingControl.xcodeproj -scheme RecordingControl -destination "generic/platform=watchOS Simulator" -derivedDataPath "$RUNNER_TEMP/watch" CODE_SIGNING_ALLOWED=NO build
plutil -p "$app/Info.plist"
xcrun simctl terminate "$id" dev.bota.examples.recording.watchkitapp || true
xcrun simctl install "$id" "$app"; xcrun simctl launch "$id" dev.bota.examples.recording.watchkitapp; sleep 12
xcrun simctl io "$id" screenshot "$out/backend.png"
