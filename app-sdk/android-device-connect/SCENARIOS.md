# Kotlin examples for Android

[Run the sample](README.md#run) · [Integration setup](#integration-setup)

| Area | Examples |
| --- | --- |
| Devices | [Scan and connect](#scan-and-connect) · [Bind a device](#bind-a-device) · [Unbind a device](#unbind-a-device) · [Auto reconnect](#auto-reconnect) · [Device status](#device-status) · [Factory reset](#factory-reset) |
| Wi-Fi | [Scan Wi-Fi](#scan-wi-fi) · [Join Wi-Fi](#join-wi-fi) · [Saved networks](#saved-networks) · [Wi-Fi status](#wi-fi-status) |
| Recordings | [Recording controls](#recording-controls) · [Recording catalog](#recording-catalog) · [BLE sync](#ble-sync) · [Local Wi-Fi transfer](#local-wi-fi-transfer) · [Delete recordings](#delete-recordings) |
| Firmware and operations | [Firmware update](#firmware-update) · [Device settings](#device-settings) · [Heartbeat](#heartbeat) · [Logs and diagnostics](#logs-and-diagnostics) |

## Integration setup

[Run the app](README.md#run) with **2.0.0-beta.28** for discovery, connection,
device status and Wi-Fi scanning. The [local source preview](README.md#optional-local-sdk-preview)
adds secure Wi-Fi setup, saved networks, authorized recording controls, local
Wi-Fi transfer and Bluetooth firmware updates. The host calls the additional
methods explicitly after checking the current device and user consent.
Run `./gradlew :app:testDebugUnitTest :app:assembleDebug :app:lintDebug` to
check the build and [simulated callbacks](app/src/test/java/dev/bota/examples/connect).
Physical-device checks below require your own authorized test device.

Copy the [base scenarios](app/src/main/java/dev/bota/examples/connect)
into the same package. For preview features add the
[preview sources](app/src/preview/java/dev/bota/examples/connect). Add `android.permission.INTERNET` to a host that uses HTTP.
Inject `Pairings` with your authenticated HTTPS request function. A null body
means GET and a map means JSON POST. Decode successful JSON objects into
`Map<String, Any?>`, reject errors and disable redirects and automatic retries.
The [pairing backend](../../end-to-end/device-binding/README.md#backend-routes)
provides only the listed routes. Keep API keys on the server.

For an existing binding, capture the verified SDK object and a session guard.
Here `isCurrent` belongs to the app and checks the login, project, selection,
binding generation and operation lifetime. Keep one `DeviceActions` per client.

```kotlin
val actions = DeviceActions() // One instance shared across all screens
val api = Pairings(authenticatedRequest)
val link = Link(client, device, isCurrent)
val owner = link.checked { api.lookup(device.serialNumber) }.binding(device.serialNumber)
val session = BoundDevice(link, owner)
val status = actions.run { session.status() }
```

Use [actions.run](app/src/main/java/dev/bota/examples/connect/ConnectionScenarios.kt#L171) around each user action.
Get approval and save a scoped intent before any write. Invalidate the guard
on ownership changes, disconnects and new selections. Clear old UI, cancel and
join jobs, close Wi-Fi sessions and await `actions.shutdown(client::destroy)`
before changing accounts. Stop if cleanup fails. Never log private responses,
radio addresses, credentials, recordings or diagnostic payloads.

## Scan and connect

[MainActivity](app/src/main/java/dev/bota/examples/connect/MainActivity.kt#L38) asks for Bluetooth access and collects
a bounded scan. Pass the expected serial and the selected result to
`client.devices.connect(expected, candidate)`. Verify the connected serial.
If verification fails, check the printed serial and scan again. Advertising
names cannot establish identity.

## Bind a device

For an available device with no credential, call
[api.bind](app/src/main/java/dev/bota/examples/connect/BindingScenarios.kt#L80) with the link and two durable
callbacks. Store the attempt ID before provisioning and mark it provisioned
only after the device accepts the encrypted credential. Register Bota Pin and
Bota Pin 4G as `bota_pin`, and Bota Note as `bota_note`. Reject unknown models.

```kotlin
val confirmation = api.bind(link, saveAttempt, saveProvisioned)
val owner = confirmation.binding(device.serialNumber)
```

Expect `paired` and the same device ID and generation on owner lookup. If the
confirmation reply is lost, [confirm](app/src/main/java/dev/bota/examples/connect/BindingScenarios.kt#L141) only the
same saved, provisioned attempt. Abort only a known unfinished attempt. For a
leftover credential, stop and reconcile the saved attempt and ownership on the backend.
In the preview pass the complete response to
[setup.afterPairing](app/src/preview/java/dev/bota/examples/connect/WiFiSetup.kt#L166). A missing country response
calls for country synchronization on the same binding.

## Unbind a device

After explicit confirmation of this owner, call
[api.unbind(session, owner, saveCleared)](app/src/main/java/dev/bota/examples/connect/BindingScenarios.kt#L152).
In the preview, use [api.unbindProtected](app/src/preview/java/dev/bota/examples/connect/PreviewScenarios.kt#L132)
to have the SDK hold the protected BLE connection during the grant callback.
The backend issues one deprovision grant for a fresh device nonce. Persist
device success before cloud unpairing. Expect `unpaired` and retained recordings.
If the answer is lost, check ownership and the saved step before continuing.
Never replay a grant or unpair a new generation. A production backend must
check the expected generation atomically when changing a binding.

## Auto reconnect

After unexpected loss, launch
[client.autoReconnect(owner, stillWanted, api)](app/src/main/java/dev/bota/examples/connect/ConnectionScenarios.kt#L22)
once in a foreground job. Cancel it on manual disconnect, account changes or
lost permission. Only transient failures get up to three attempts. Success
requires a fresh pairing read and matching server ownership. After rejection
return to manual selection. Create a new preview Wi-Fi session on reconnect.

## Device status

[session.status() and session.monitorStatus](app/src/main/java/dev/bota/examples/connect/ConnectionScenarios.kt#L64)
read a snapshot or deliver updates. Check the battery, device state and
`syncActive`. Stop the collector on disconnect. A null display update clears
stale values. Unknown state or a failed read blocks idle-only actions.

## Factory reset

**This erases all local recordings, including unsynced audio.** Require explicit
approval, supported firmware (1.0.20+) and an idle device. Your backend
[requests the reset](https://docs.bota.dev/api-reference/devices/reset) and saves
the command, binding generation and completion token. Keep the token server-side.

Use [session.erase](app/src/main/java/dev/bota/examples/connect/MaintenanceScenarios.kt#L39) with that exact command,
a durable result store and a backend
[reset grant](https://docs.bota.dev/api-reference/devices/factory-reset-grant)
callback. Record the deletion count before local finalization. Only after the
SDK completes can the backend acknowledge that command as executed. Reconcile
uncertainty via [resumeReset](app/src/main/java/dev/bota/examples/connect/MaintenanceScenarios.kt#L63) for the same
pending command and saved result. A wipe may already have cleared pairing.
Missing evidence requires recovery with the original backend account.
Never start another erase automatically.

## Scan Wi-Fi

For a configured device, [confirm country setup](app/src/main/java/dev/bota/examples/connect/MainActivity.kt#L83)
before scanning. The [scan guard](app/src/main/java/dev/bota/examples/connect/WiFiSession.kt#L14) checks the current
pairing. Expect a network count, which can be zero. In the preview,
[setup.scan()](app/src/preview/java/dev/bota/examples/connect/WiFiSetup.kt#L94) tries signed country delivery first.
If the device refuses, inspect firmware, project country and connection state.

## Join Wi-Fi

**Preview only in Kotlin.** Create [one session](app/src/preview/java/dev/bota/examples/connect/WiFiSetup.kt#L71)
per verified binding. Call `onReconnect()` on a new connection, then
[setup.connect(ssid, password)](app/src/preview/java/dev/bota/examples/connect/WiFiSetup.kt#L109). Both new and saved
joins require signed project country success before the Wi-Fi grant. Passwords
stay off the backend. Check status after acceptance or a timeout. An explicit
retry needs a new authorization. `setup.disconnect()` disconnects Wi-Fi only.
Use the [local Kotlin preview](README.md#optional-local-sdk-preview) for this secure profile.
The published beta.28 Kotlin package supports status and scans only for this profile.

For a direct join on an existing binding, pass the authenticated backend and
a callback that checks the current account, binding and connection.

```kotlin
val setup = client.wifi.setupSession(
    device, deviceId, bindingGeneration, post = api::post, isCurrent = isCurrent,
)
try {
    setup.onReconnect()
    check(setup.connect(ssid, password) == WiFiConfigResult.Success)
    val status = setup.status() // Verify the selected network before reporting success.
} finally {
    setup.close()
}
```

## Saved networks

In the preview, [read capabilities and list networks](app/src/preview/java/dev/bota/examples/connect/WiFiSetup.kt#L122)
on the authenticated session. Tap a name and call
[setup.connectSaved(ssid)](app/src/preview/java/dev/bota/examples/connect/WiFiSetup.kt#L116) to reuse the
device's credentials. Verify association. A missing profile requires a new join.

Only offer [forget](app/src/preview/java/dev/bota/examples/connect/WiFiSetup.kt#L142) on supported personal
entries after explicit confirmation. Pass the exact snapshot ID, reference and SSID.
List again to verify removal. Refresh a stale selection before requesting another
action, and leave managed entries to the administrator. Older firmware can lack
listing or removal even if a saved join works.

## Wi-Fi status

[Read a snapshot](app/src/main/java/dev/bota/examples/connect/MainActivity.kt#L67) or collect
[session.monitorWiFi](app/src/main/java/dev/bota/examples/connect/ConnectionScenarios.kt#L75). The result describes
device Wi-Fi. Treat connecting as pending and confirm internet access separately.
Cancel and join the observer before changing sessions or starting setup.

## Recording controls

With consent and an idle recorder, call
[session.record](app/src/main/java/dev/bota/examples/connect/RecordingScenarios.kt#L27). Your server authenticates
the user and requests a fresh
[recording grant](https://docs.bota.dev/api-reference/devices/recording-grant)
for each action. The pairing backend's `/grant` is for unpairing.

```kotlin
val started = session.record(RecordingAction.Start, grant)
val id = checkNotNull(started.recordingId)
// In a separate, explicitly authorized Stop action
val stopped = session.record(RecordingAction.Stop(id), grant)
```

Check `active` and the recording ID again after a timeout. Never stop a different
recording. Kotlin beta.28 exposes start and stop only. In the preview,
[read activity and control the selected recording](app/src/preview/java/dev/bota/examples/connect/PreviewScenarios.kt#L31).
Use the exact UUID shown to the user. A null activity or missing pause support
disables the corresponding controls.

```kotlin
val active = checkNotNull(session.activity())
check(active.pauseSupported && active.state == "recording")
val target = checkNotNull(active.recordingUuid)
val paused = session.changeCapture(CaptureChange("pause", target), authorize)
check(paused.state == "paused" && paused.recordingUuid == target)
// On a separate user action, pass "resume" and that same verified target.
```

Use `CaptureChange("start", null)` to start and `CaptureChange("stop", target)`
to stop. The SDK checks the nonce and recording identity around each grant.
After a lost receipt, reconnect and inspect activity before any new command.

## Recording catalog

On an idle, paired device call [session.catalog()](app/src/main/java/dev/bota/examples/connect/RecordingScenarios.kt#L76).
Keep `PendingRecording.Legacy` separate from `PendingRecording.EncryptedV2`.
The [standalone catalog](../android-recording-catalog/README.md) shows how to
display metadata. Refresh after any selection change. Listing transfers no audio.

## BLE sync

Use [transferConfiguration](app/src/main/java/dev/bota/examples/connect/MaintenanceScenarios.kt#L14) at initial client
configuration. Require compatible encrypted-v2 firmware and an authenticated
recordings backend.
Reserve the exact selection exclusively across BLE, Wi-Fi and cellular. Save its
operation ID and authorize source cleanup before starting.

[session.syncEncrypted](app/src/main/java/dev/bota/examples/connect/RecordingScenarios.kt#L84) rechecks the live
metadata and idle state. Your native provider calls `context.readAuthNonce()`
within the SDK callback. Supply v2 authorization, upload context, private
staging, manifest, finalization and signed receipt callbacks.
Check scope in every callback. On failure keep the
device copy and journal. Reconcile that operation before any retry. Do not
downgrade or start another transport on link loss.

## Local Wi-Fi transfer

**Preview, Android 10+ in the foreground.** Call
[session.syncLocalWiFi](app/src/preview/java/dev/bota/examples/connect/PreviewScenarios.kt#L97)
with the same exclusive reservation as BLE sync and one encrypted-v2 recording.
Declare the [network permissions](app/src/preview/AndroidManifest.xml) and obtain
Nearby Wi-Fi Devices permission on Android 13+ or precise location on older
supported versions. Keep the BLE connection open and accept the OS network prompt.

```kotlin
actions.run {
    session.syncLocalWiFi(selection, operationId, requireReservation, postControlGrant, prepare)
}
```

The backend must issue `local_wifi`-only upload material and relay the SDK's opaque
JSON to the current device's local Wi-Fi control-grant API. Return the complete
grant JSON. Keep hotspot credentials, pins and recording data inside the SDK.
Expect hotspot closure before staging and a verified publication receipt before
device confirmation. On interruption retain the reservation and reconcile the
same transfer. Resolve existing BLE checkpoints before changing transport.
The published beta.28 sample uses [BLE sync](#ble-sync).

**Marked source.** Keep BLE connected throughout. Require marker support on
the device and the backend. Pass the original selection with `markersRequired`
intact. Return an 864-byte kind 5 authorization bundle, provide `submitMarkers`
on the material and return the complete 632-byte kind 6 receipt bundle.
The SDK checks every saved marker, submits the documents with the same audio
capture and requires matching terminal device status. A missing marker, receipt
or completion status blocks cleanup. Never strip markers to enable handover.

**Optional offline handover.** Only one unmarked managed BATCH recording can
use this path. Require explicit consent to release Bluetooth and later confirm
the source, firmware handover v1, a renewable managed session, server
`offline_delivery_v1` and the coordinated upload service. The binding demo
backend does not supply these upload routes. Keep partner credentials on
your backend. Persist the account and project scope, binding, source metadata,
exclusive operation and upload session. Recreate
[OfflineCapture](app/src/preview/java/dev/bota/examples/connect/OfflineCapture.kt#L13)
from those values, including after app restart. Its owner check must still work
with Bluetooth and Internet disconnected.

1. Disable auto-reconnect and obtain permission in the foreground. Implement the
   [grant and request callbacks](app/src/preview/java/dev/bota/examples/connect/OfflineCapture.kt#L31)
   on your authenticated backend. Route the SDK body to the selected device's
   local Wi-Fi handover grant or fresh control grant. Scope each delivery request
   to the original upload. Consume byte slices immediately. Never redirect,
   log or persist request credentials.
2. [Capture](app/src/preview/java/dev/bota/examples/connect/OfflineCapture.kt#L68)
   online with the trusted BLE connection. The SDK preaccepts the manifest.
   `pending` means commitment is uncertain. At `active` the SDK has verified
   takeover and releases BLE. Accept the hotspot prompt. Keep the operation
   alive through BLE loss. A `pending_upload` result preserves the local copy.
3. Once Internet returns,
   [resume](app/src/preview/java/dev/bota/examples/connect/OfflineCapture.kt#L84)
   on the same configured client, even without a device. Set `explicitResume`
   only for a user action. Keep `dormant` until then. Recheck `pending_upload`
   or `await_publication` on the next wake. Reconcile the exact session for
   `needs_reconciliation` or `needs_device`. Never open a second writer or reuse
   a damaged prefix. Stop on `stopped` or an owner change.
4. On `pending_confirmation` reconnect, verify the same binding and
   [confirm](app/src/preview/java/dev/bota/examples/connect/OfflineCapture.kt#L89)
   with the original approved material, fresh context and signed receipt.
   Require `confirmed` before clearing the reservation. Expired device history
   alone cannot prove source cleanup.

```kotlin
// Dispatch these separately at the corresponding lifecycle events.
val captured = task.capture(session, prepare)
val recovered = task.resume(client, explicitResume = true)
if (recovered == "pending_confirmation") {
    check(task.confirm(reconnected, restore) == "confirmed")
}
```

## Delete recordings

**SDK-confirmed cleanup only.** The [v2 transfer](app/src/main/java/dev/bota/examples/connect/RecordingScenarios.kt#L84)
lets the SDK verify the exact completion receipt and confirm the source.
Refresh the catalog after success. If confirmation is uncertain, recover that
upload. A cloud ID or successful transcript cannot authorize independent device
deletion. Never call a legacy confirm operation as a delete shortcut.
For [offline handover](#local-wi-fi-transfer), retain the operation through
publication and the separate device confirmation.

## Firmware update

Use [session.assignUpdate](app/src/main/java/dev/bota/examples/connect/MaintenanceScenarios.kt#L83) with an approved
device-filtered release, sufficient power and configured Wi-Fi or cellular.
Suspend app reconnect. The host persists intent, calls its authenticated
[assignment backend](https://docs.bota.dev/api-reference/firmware/assign-ota)
and saves the returned assignment. BLE then disconnects so the device can
receive the update on its own heartbeat.

Use [readOnce](app/src/main/java/dev/bota/examples/connect/MaintenanceScenarios.kt#L107) with the backend's unwrapped
GET `data` under the host's bounded polling policy.
Stop on missing, replaced, failed or cancelled assignments. After `applied`,
reconnect and [verify the exact version](app/src/main/java/dev/bota/examples/connect/MaintenanceScenarios.kt#L123).
Reconcile a lost POST before any new assignment.

For **Bluetooth delivery in the preview**, [construct an approved release and install it](app/src/preview/java/dev/bota/examples/connect/PreviewScenarios.kt#L61)
from your backend's device-specific metadata. Supply a trusted HTTPS host,
version, size, CRC32, download ID and SHA-256. The SDK verifies the downloaded
image before asking your callback for the one-time grant bound to that device
and release. Collect progress through `Complete` and check the installed version
on the reconnected device. Never replay a grant after a reboot or timeout.
Use device assignment with the published beta.28 package.

## Device settings

[session.setWiFiIdleTimeout(120)](app/src/main/java/dev/bota/examples/connect/ConnectionScenarios.kt#L96) reads current
settings, updates one field and verifies readback. Supply 10–2540 seconds in
ten-second steps. Bota Note settings exclude cellular. On mismatch reread
settings before another change.

## Heartbeat

[session.heartbeat(relay)](app/src/main/java/dev/bota/examples/connect/ConnectionScenarios.kt#L112) uses fresh device
status and SDK presence for this binding. The host owns scheduling and
[authenticated relay](https://docs.bota.dev/api-reference/devices/heartbeat),
including any command handling. Check `client_context_result` independently
of status acceptance. Stop on scope mismatch. For a heartbeat that explicitly
requests country synchronization, pass the same response to
[setup.afterHeartbeat](app/src/preview/java/dev/bota/examples/connect/WiFiSetup.kt#L170) in the preview. The example
pairing server exposes only the narrower country route.

## Logs and diagnostics

With consent, [session.countLogs](app/src/main/java/dev/bota/examples/connect/ConnectionScenarios.kt#L138) displays
a count without emitting message content. Stop the collector before reading
diagnostics. [session.sendDiagnostics](app/src/main/java/dev/bota/examples/connect/ConnectionScenarios.kt#L148)
passes a batch to your approved, privacy-filtering backend callback. Return
only unique event IDs durably accepted from that read. An empty acceptance
list or an ambiguous response leaves events on the device for reconciliation.

## Appendix · Other languages

[Swift](../apple-device-connect/SCENARIOS.md) · [Dart](../flutter-device-connect/SCENARIOS.md) · [TypeScript](../react-native-device-connect/SCENARIOS.md)
