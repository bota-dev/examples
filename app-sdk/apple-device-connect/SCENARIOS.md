# Swift examples for iOS and macOS

[Run the sample](README.md#run) · [Integration setup](#integration-setup)

| Area | Examples |
| --- | --- |
| Devices | [Scan and connect](#scan-and-connect) · [Bind a device](#bind-a-device) · [Unbind a device](#unbind-a-device) · [Auto reconnect](#auto-reconnect) · [Device status](#device-status) · [Factory reset](#factory-reset) |
| Wi-Fi | [Scan Wi-Fi](#scan-wi-fi) · [Join Wi-Fi](#join-wi-fi) · [Saved networks](#saved-networks) · [Wi-Fi status](#wi-fi-status) |
| Recordings | [Recording controls](#recording-controls) · [Recording catalog](#recording-catalog) · [BLE sync](#ble-sync) · [Local Wi-Fi transfer](#local-wi-fi-transfer) · [Delete recordings](#delete-recordings) |
| Firmware and operations | [Firmware update](#firmware-update) · [Device settings](#device-settings) · [Heartbeat](#heartbeat) · [Logs and diagnostics](#logs-and-diagnostics) |

## Integration setup

The [SwiftUI app](README.md#run) runs discovery, connection, status and Wi-Fi
inspection. The default target uses **2.0.0-beta.28**. Sections marked **Source preview**
use the [local SDK build](README.md#optional-local-sdk-preview-for-wi-fi-setup)
and are unreleased.
They are methods to copy into your app. Opening the sample never starts a recording,
uploads data, unbinds a device or performs a reset.

After verifying the serial, capture one [device session](Sources/BotaConnect/BindingExamples.swift#L157).
Use the same configured client throughout. The following names describe callbacks
your app supplies.

```swift
let backend = BindingBackend(request: authenticatedRequest)
let examples = try await DeviceExamples(
    client: client, device: device, expectedSerial: expectedSerial, backend: backend,
    isCurrent: stillSignedInAndConnected, save: journalBeforeWrite
)
let existing = try await backend.lookup(serial: device.serialNumber)
```

- `authenticatedRequest(path, body)` calls the [device-binding backend](../../end-to-end/device-binding/README.md#run-the-backend).
  A nil body selects GET. Send JSON for POST. Use your app session over HTTPS,
  refuse redirects and reject non-2xx responses. Keep the Bota API key on the server.
- Return false permanently from `isCurrent` when the account, project, binding,
  connection or selection changes. Use a new session after reconnecting. The SDK
  presence session provides an additional check for Bluetooth replacement.
- Store each [intent](Sources/BotaConnect/BindingExamples.swift#L141) durably under
  the captured scope. Refuse unresolved duplicates. Keep grants and credentials out
  of the journal. Reconcile uncertain results before accepting another action.
- Run one operation at a time. Cancel and await it before changing sessions.
  Extra callbacks for grants, upload and telemetry represent your own backend.
  They are separate from the included pairing service.

Run `swift test` for [synthetic lifecycle tests](Tests/BotaConnectTests/ConnectModelTests.swift)
and [scenario tests](Tests/BotaConnectTests/DeviceExamplesTests.swift). Verify the
device outcomes below on approved hardware before shipping.

## Scan and connect

Use [the public SDK calls](Sources/BotaConnect/ConnectModel.swift#L21) and
[selection flow](Sources/BotaConnect/ConnectModel.swift#L114) with Bluetooth permission
and the exact expected serial. Scan for ten seconds, then select a candidate. Expect
the verified serial, firmware and MTU. If verification fails, stop and check the label.
A Bluetooth name alone cannot identify the device.

## Bind a device

Use [bind](Sources/BotaConnect/BindingExamples.swift#L187) only when the server
returns `available` and the device is unpaired. [Prepare the envelope](Sources/BotaConnect/BindingExamples.swift#L43)
inside the SDK callback. Save the returned pairing ID before delivering the credential.
If material preparation fails before the SDK receives the envelope, abort only
that exact attempt while its original scope is current. After installation,
confirm the attempt and check the server owner.

```swift
let confirmed = try await examples.bind()
let owner = confirmed.owner
```

If the confirmation response was lost, call [finishBinding](Sources/BotaConnect/BindingExamples.swift#L210)
with the journaled installed attempt. A failed country delivery leaves the pairing intact.
If a credential is already present on an apparently unbound device, stop and
reconcile the original attempt with your backend. Never replace a credential
based on a failed lookup.

## Unbind a device

After explicit user approval, call [unbind](Sources/BotaConnect/BindingExamples.swift#L219)
with the verified owner. The [server exchange](Sources/BotaConnect/BindingExamples.swift#L102)
checks ownership around the grant and removes the server binding only after successful
device deprovisioning. Expect `unpaired` and retain recordings. If the answer is lost,
read the pairing state and look up the original owner before reconciling the last
server step. Never reuse a grant or start a reset to repair an unbind.

## Auto reconnect

Call [autoReconnect](Sources/BotaConnect/DeviceExamples.swift#L6) from your foreground
connection-loss handler after the old operation has settled. Preserve the verified
serial and use the peripheral ID only as a hint. The example retries two transient
failures and drops a late or mismatched connection. End the retry lease on manual
disconnect, logout or backgrounding. The default UI leaves reconnection manual.

## Device status

Call [status](Sources/BotaConnect/DeviceExamples.swift#L40) on a live connection or
use [Read status](Sources/BotaConnect/ConnectModel.swift#L145). Expect battery,
storage and pending count from the selected device. Clear the displayed snapshot
on disconnection. A pending count alone cannot authorize a transfer.

## Factory reset

**Destructive.** Confirm the exact serial and explain that local recordings can
be erased. [reset](Sources/BotaConnect/DeviceExamples.swift#L118) requires a unique
server command, matching binding generation, dedicated reset grant provider and
durable result callback. Store the result before the SDK sends its receipt.
After a lost receipt use [resumeResetReceipt](Sources/BotaConnect/DeviceExamples.swift#L145)
with the original journal. If no matching pending result exists, stop and reconcile.
Never resubmit the reset automatically.

## Scan Wi-Fi

In the **source preview**, use [openWiFi](Sources/BotaConnect/DeviceExamples.swift#L258)
and `try await session.scan()`. The SDK requests the signed project country.
If the service becomes unavailable, firmware may still allow scanning. Never
infer the applied country from nearby networks.

With beta.28, use [scanWiFi](Sources/BotaConnect/DeviceExamples.swift#L55) only
after observing successful signed country delivery on this connection.

## Join Wi-Fi

**Source preview.** [openWiFi](Sources/BotaConnect/DeviceExamples.swift#L258)
passes the full pairing confirmation to `onBound`. On a verified reconnect, omit
`confirmation` to use `onReconnect`. Your authenticated `post` callback must
return JSON even for HTTP errors and throw on transport failures. Use the
[sample backend](../../end-to-end/device-binding/README.md#run-the-backend).

```swift
let session = try await examples.openWiFi(owner, confirmation: confirmed.response, post: post)
defer { session.close() }
let result = try await session.connect(ssid: ssid, password: password)
guard result == .success else { throw ScenarioError.refused }
let status = try await session.status()
```

Every join requires a fresh successful country delivery before requesting a
one-use grant. The network password stays on the app-to-device path. Verify
the connected SSID separately and close the session on a binding change.
Use `try await session.disconnect()` to leave Wi-Fi. The Swift beta.28
legacy configuration call cannot authorize secure Wi-Fi v2/v3.

## Saved networks

**Source preview.** Use `try await session.connectSaved(ssid: ssid)` to join an
existing profile. Listing and removal need firmware support. The
[SwiftUI preview](README.md#optional-local-sdk-preview-for-wi-fi-setup)
provides a confirmation dialog.

```swift
let support = try await session.savedCapabilities()
guard support.list else { throw ScenarioError.unsupported }
let snapshot = try await session.listSaved()
```

Display `snapshot.networks` and allow [forgetWiFi](Sources/BotaConnect/DeviceExamples.swift#L282)
only for a removable personal entry. Confirm the exact selection, including its
reference when names repeat. Reload after every deletion attempt. A scan result
cannot authorize removal. Swift beta.28 lacks these operations.

## Wi-Fi status

Use [watchWiFi](Sources/BotaConnect/DeviceExamples.swift#L66) for a fresh read
followed by notifications. Verify `connected` and the intended SSID. Clear stale
values on loss or stream termination. Cancel and await the monitor before
starting another operation that uses the same characteristic.

## Recording controls

With recording consent, call [record](Sources/BotaConnect/RecordingExamples.swift#L38)
with `.start` or `.stop(recordingID:)`. Your host authorizes each action for
the current owner and nonce. After an uncertain command, reconnect and read
the actual state before deciding how to proceed.

**Source preview.** [The callback path](Sources/BotaConnect/RecordingExamples.swift#L43)
also supports `.pause(recordingID:)` and `.resume(recordingID:)` when the device
reports support, the expected activity and a measured duration.

```swift
guard let activity = try await client.controls.readRecordingActivity(from: device),
      activity.pauseSupported, activity.state == "recording",
      let id = activity.recordingUUID else { throw ScenarioError.unsupported }
try await examples.record(owner, action: .pause(recordingID: id), grant: issueRecordingGrant)
```

A successful transition requires the matching UUID and a fresh paused or
recording snapshot after the command receipt. Never substitute Stop for Pause.

## Recording catalog

Call [catalog](Sources/BotaConnect/RecordingExamples.swift#L85) while idle and paired.
Keep the returned `legacy` and `encryptedV2` variants distinct. The result is
metadata only. Reload after a changed selection or interrupted transfer.

## BLE sync

Use [syncBLE](Sources/BotaConnect/RecordingExamples.swift#L100) with an exact V2
catalog entry, a durable operation UUID and an authenticated
`EncryptedUploadV2ProfileProvider`. Require the backend to confirm exclusive
upload ownership. Inside the provider use the SDK's fresh capability, selected
recording, checkpoint and nonce callback. Supply the upload context, staging,
manifest, finalization and signed receipt callbacks for that same scope.

```swift
try await examples.syncBLE(owner, recording: selected, operationID: operationID,
                           provider: authorizedProfile)
```

The [SDK workflow](https://github.com/bota-dev/app-sdk/blob/v2.0.0-beta.28/docs/architecture/encrypted-upload-v2.md#order-of-one-upload)
owns transfer and receipt verification. On interruption keep the checkpoint
and reconcile that exact upload. Never start a parallel fallback or switch to legacy.

## Local Wi-Fi transfer

**Source preview, iOS only.** Enable Hotspot Configuration, describe local network
usage and ask for explicit approval. Begin with an idle, paired device on a
verified BLE connection. The macOS preview compiles these methods and rejects
hotspot access. Swift beta.28 supports [BLE sync](Sources/BotaConnect/RecordingExamples.swift#L100).

[Transfer with BLE control](Sources/BotaConnect/RecordingExamples.swift#L131)
uses an observed v2 catalog row, including marked recordings.

```swift
try await examples.syncLocalWiFi(owner, recording: selected, operationID: operationID,
                                 controlGrant: issueLocalControlGrant, provider: localProfile)
```

Request only `local_wifi` from your authenticated server using
`context.localWiFiCapabilities`. For marked rows require the marker capability
and `markers_required`, supply a kind 5 bundle, implement `submitMarkers` and
obtain both kind 6 receipts. The SDK verifies and saves the seal and all pages
before joining the hotspot. Keep BLE until confirmation. An interrupted
transfer must use the same scope and replay metadata. A pending BLE checkpoint
cannot switch to this route.

**Optional offline handover pilot.** Use one ordinary unmarked recording on
qualified firmware implementing handover v1 timing revision 0.5 or later.
The server must authorize `offline_delivery_v1`. Persist the operation ID,
catalog row, owner and [stable scope](Sources/BotaConnect/RecordingExamples.swift#L172)
in the original account. The device-binding example backend does not implement
the upload server. Supply these callbacks from your authenticated backend.

```swift
let scope = try DeviceExamples.offlineScope(accountProject: accountProject, serial: serial,
    owner: owner, recording: selected, operationID: operationID)
let transfer = LocalWiFiHandover(scope: scope, isCurrent: isCurrentOwner,
    grant: issueGrant, request: authenticatedSessionRequest, onState: updateTransferUI)
let phase = try await examples.captureOffline(owner, recording: selected,
    operationID: operationID, handover: transfer, provider: localProfile)
```

1. [Capture](Sources/BotaConnect/RecordingExamples.swift#L182) calls the paired
   grant endpoint when the JSON contains `handover_version` and the control-grant
   endpoint for recovery. Send request paths only under the authenticated upload
   session collection. Preserve headers and octets, reject redirects and errors,
   and return the response JSON. Bind `isCurrentOwner` to account, project,
   device, binding and capture independently of BLE. Only `active` allows the
   SDK to release Bluetooth. Keep automatic reconnect paused during this phase.
2. [Resume publication](Sources/BotaConnect/RecordingExamples.swift#L201) after
   `pending_upload`, including after an app restart. Recreate the same transfer
   with fresh authentication. Call
   `try await DeviceExamples.publishOffline(client: client, handover: transfer, wake: true)`
   when connectivity returns. For periodic checks pass `false`. Wait on
   `await_publication`, stop on `stopped` and reconcile `needs_device` or
   `needs_reconciliation` against the original owner. Never start a duplicate.
3. On `pending_confirmation`, reconnect by serial, rebuild the verified example
   and [confirm the original recording](Sources/BotaConnect/RecordingExamples.swift#L207)
   with the same operation ID. The provider must return the original published
   session and signed receipt. Preserve evidence on any ambiguous OFF, receipt,
   CONFIRM or terminal status. Never issue a separate delete.

## Delete recordings

**Receipt-gated cleanup only.** [Encrypted BLE sync](Sources/BotaConnect/RecordingExamples.swift#L109)
delivers the verified completion receipt and sends CONFIRM within the SDK.
Refresh the catalog to verify removal. Preserve the source on missing confirmation.
An HTTP success, transcript or legacy upload flag cannot authorize deletion.
Never use legacy `confirmRecording` as a general delete command.

## Firmware update

**Source preview over BLE.** [updateOverBluetooth](Sources/BotaConnect/DeviceExamples.swift#L293)
requires an approved release, its HTTPS UFW metadata, lowercase SHA-256 and an
authenticated callback that requests the same release’s Bluetooth grant.
The SDK checks size and SHA-256 before requesting the grant. Omit CRC when the
release only supplies SHA-256. The SDK calculates CRC from the file. Observe progress,
reconnect after reboot and verify the exact serial and target version. Keep the
update unresolved after an interruption until the device version is known.

**Wi-Fi or cellular delivery through your backend.** Swift beta.28 cannot pass
the [required Bluetooth grant and matching UFW metadata](https://docs.bota.dev/guides/firmware-updates).
Use a promoted release and its exact target version from the device's compatible
list. Check power and connectivity, confirm the update and stop auto reconnect.

1. Call [requestFirmware](Sources/BotaConnect/DeviceExamples.swift#L158). Your
   authenticated `assign` callback rechecks ownership and binding generation,
   posts `firmware_release_id` once to `/v1/devices/{id}/ota` on the server
   and returns the assignment ID. The example journals it and disconnects BLE
   to allow the device's own heartbeat. Reconcile a lost reply before any retry.
2. While disconnected, call [status](Sources/BotaConnect/DeviceExamples.swift#L190)
   with a bounded polling interval and deadline. Check the account and binding
   independently of BLE. Your backend returns the [latest GET response](Sources/BotaConnect/DeviceExamples.swift#L190)
   from the same route. Stop on a missing or changed assignment, failure or
   cancellation. Pending and delivered both require further observation.
3. Only after `applied`, reconnect by serial and call
   [verifyInstalled](Sources/BotaConnect/DeviceExamples.swift#L209) on the new
   session. A different observed version leaves the update unconfirmed.

## Device settings

[changeWiFiIdleTimeout](Sources/BotaConnect/DeviceExamples.swift#L100) reads the
current settings, changes one timeout in ten-second steps and reads it back.
Use only firmware with a known supported settings format. The Swift facade
does not expose the parser's version flag. If read-back differs, stop and inspect
the device rather than overwriting unrelated settings.

## Heartbeat

Use [heartbeat](Sources/BotaConnect/DeviceExamples.swift#L80) from the host's timer.
The SDK supplies passive session metadata. Your authenticated backend checks
ownership and relays the fresh snapshot. Skip stale sessions and wait for the
next scheduled observation on failure. For country delivery use
[the Wi-Fi session](Sources/BotaConnect/DeviceExamples.swift#L258) in the source
preview. Forward each authenticated heartbeat response from this same binding
with `try await session.handleHeartbeat(response)`. Close the session when the
account or connection changes.

## Logs and diagnostics

[monitorLogs](Sources/BotaConnect/DeviceExamples.swift#L219) counts lines without
printing raw messages. Collect support data only with consent.
[diagnostics](Sources/BotaConnect/DeviceExamples.swift#L239) submits a batch and
acknowledges only the unique event IDs accepted from that batch. If delivery is
uncertain or the connection changes, leave the events unacknowledged.

## Appendix · Other languages

[Kotlin](../android-device-connect/SCENARIOS.md) · [Dart](../flutter-device-connect/SCENARIOS.md) · [TypeScript](../react-native-device-connect/SCENARIOS.md)
