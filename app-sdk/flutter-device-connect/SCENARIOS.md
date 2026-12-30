# Dart examples for Flutter

[Run the sample](README.md#run) · [Integration setup](#integration-setup)

| Area | Examples |
| --- | --- |
| Devices | [Scan and connect](#scan-and-connect) · [Bind a device](#bind-a-device) · [Unbind a device](#unbind-a-device) · [Auto reconnect](#auto-reconnect) · [Device status](#device-status) · [Factory reset](#factory-reset) |
| Wi-Fi | [Scan Wi-Fi](#scan-wi-fi) · [Join Wi-Fi](#join-wi-fi) · [Saved networks](#saved-networks) · [Wi-Fi status](#wi-fi-status) |
| Recordings | [Recording controls](#recording-controls) · [Recording catalog](#recording-catalog) · [BLE sync](#ble-sync) · [Local Wi-Fi transfer](#local-wi-fi-transfer) · [Delete recordings](#delete-recordings) |
| Firmware and operations | [Firmware update](#firmware-update) · [Device settings](#device-settings) · [Heartbeat](#heartbeat) · [Logs and diagnostics](#logs-and-diagnostics) |

## Integration setup

[Run the app](README.md#run) on published `bota_app_sdk` 2.0.0-beta.28 for
discovery, connection, status and Wi-Fi scanning. Copy the
[compatible methods](lib/scenarios) for your host. To test the **source preview**
use the [local build](README.md#optional-local-sdk-preview). It adds
[current_sdk.dart](scripts/current_sdk.dart.in), the Wi-Fi panel and
[tests](scripts/current_sdk_test.dart.in) to a temporary copy. New calls require
matching native and Dart sources. The default app never performs these writes.

Use one client per engine. Replace the default [configuration](lib/main.dart#L87)
before connecting. Inject a firmware provider if you use BLE updates.

```dart
final pairing = Pairing();
final admin = Administration();
await client.configure(admin.configuration(pairing: pairing.provisioningMaterial));
```

Create a [DeviceTarget](lib/scenarios/connection.dart#L5) for the verified
connection. Its `isCurrent` callback must reject changes to user, project,
connection, binding or selection. Serialize actions, cancel subscriptions,
drain operations and await SDK destruction before replacing a session.
Block replacement if cleanup fails.

[BoundTarget](lib/scenarios/connection.dart#L23) needs a durable, scoped intent
journal and a callback that verifies live pairing and server ownership for the
same serial, device ID and binding generation. Use
[verifyBinding](scripts/current_sdk.dart.in#L35) in the preview. Beta.28 has no
fresh pairing read. Stop if the host cannot independently verify pairing.
Never use an advertisement or `device.isProvisioned` snapshot as proof.
The [test callbacks](test/scenarios_test.dart) are for offline tests only.

## Scan and connect

Grant Bluetooth access, enter the printed serial, [scan](lib/main.dart#L150)
and [connect the selected device](lib/main.dart#L337). Check the returned serial
before enabling other controls. If it differs, disconnect and select again.

## Bind a device

In the source preview call [bindCurrent](scripts/current_sdk.dart.in#L16) for
a new device. It reads live pairing state, then uses
[Pairing.bind](lib/scenarios/binding.dart#L58) to prepare the attempt through
the authenticated [app backend](../../end-to-end/device-binding/README.md#backend-routes).
The SDK supplies its key in the provisioning callback. Only the protected
envelope goes back to the device. Keep the project key on the server.

Expect `paired`, a device ID and generation. Forward the complete response to
`session.onBound`. Recover a lost confirmation with the same accepted ID using
[confirmAccepted](lib/scenarios/binding.dart#L148). Only definitive refusal
permits abort. Stop and reconcile unknown outcomes or existing credentials
before preparing another attempt.

## Unbind a device

After explicit confirmation, [unbindCurrent](scripts/current_sdk.dart.in#L69)
uses the SDK's one-use nonce callback to request the exact removal grant.
Only verified device removal and the same binding generation permit server
unpair. Expect `unpaired` and retained recordings. Reconcile uncertain device
or server outcomes before retrying. The [beta.28 method](lib/scenarios/binding.dart#L172)
requires an external nonce reader unavailable in that package.

## Auto reconnect

After a verified connection, pass unexpected loss events from
`client.devices.connections` to [AutoReconnect.onConnection](lib/scenarios/connection.dart#L57).
Retain the serial in the current user's scope. The helper allows one attempt
at a time, with up to two retries on retryable errors. Publish only a verified
result still wanted by that user. Call and await `stop()` before an intentional
disconnect, then create a new target on the next connection.

## Device status

Call [deviceStatus](lib/scenarios/connection.dart#L105) on a current connection.
Read battery, storage and device state. Clear the UI on connection loss or a
failed read. A status snapshot alone grants no write access.

## Factory reset

**This erases every recording.** Obtain consent and a server-approved command
for the current generation. Supply a grant issuer and durable result store to
[Administration.reset](lib/scenarios/administration.dart#L33). The binding
example backend does not issue reset commands. Expect completion for that exact
command after persistence. If interrupted, retain the journal and use
[resumeReceipt](lib/scenarios/administration.dart#L76). Reconcile missing
receipts with your server. Never resend a reset to check its result.

## Scan Wi-Fi

In the [source preview](scripts/preview.dart.in#L112), open a session after
verifying the binding. Pass the complete confirmation to `onBound` or call
`onReconnect` on a new link. Tap **Scan Wi-Fi**. The SDK attempts country
synchronization before scanning. Expect network names and quality. Scanning
may succeed during an outage. For [beta.28 scans](lib/main.dart#L171) verify
country setup independently first.

## Join Wi-Fi

The [preview panel](scripts/preview.dart.in#L112) uses the SDK's secure
provisioning session. On beta.28 the signed country and secure grant APIs are
unavailable. Do not use a string grant as a fallback.

```dart
final result = await session.connect(ssid: ssid, password: password);
if (result != BotaWifiConfigResult.success) {
  throw StateError('Device refused Wi-Fi setup');
}
final status = await session.status();
```

Country synchronization must succeed before the SDK requests a join grant.
Keep the password out of server requests and logs. Check for a connected
status on the selected network. On stale binding, close and verify again.
`session.disconnect()` requests separate authorization.

## Saved networks

Choose **Saved networks** in the [preview](scripts/preview.dart.in#L112).
Call `session.savedCapabilities()` first. When supported, use
`session.listSaved()`, select a row and call `session.connectSaved(ssid: row.ssid)`.
For a removable personal profile, confirm with the user and pass the exact
snapshot, reference and SSID to `session.forget`. Refresh after changes or
rejection. Beta.28 lacks saved profile management.

## Wi-Fi status

Read the [snapshot](lib/main.dart#L193) or listen to
[wifiStatus](lib/scenarios/connection.dart#L119) while connected. Expect the
device's own connection state. Handle failure and stream termination, clear
stale network names and await subscription cancellation on exit.

## Recording controls

[record](scripts/current_sdk.dart.in#L111) handles start, pause, resume and
stop. Use [activity](scripts/current_sdk.dart.in#L99) to select a recording UUID
and check pause support. Provide a fresh action-specific grant through the
nonce callback. The binding backend has no recording grant route. Verify state
and UUID after each write and reconcile ambiguous outcomes.

```dart
final active = await record(bound, Control.start, authorize: issueGrant);
await record(bound, Control.pause, selectedUuid: active.recordingUuid, authorize: issueGrant);
await record(bound, Control.resume, selectedUuid: active.recordingUuid, authorize: issueGrant);
await record(bound, Control.stop, selectedUuid: active.recordingUuid, authorize: issueGrant);
```

[Beta.28 controls](lib/scenarios/recordings.dart#L9) support start and stop
with external grants. Pause and resume require the source preview.

## Recording catalog

Use [encryptedCatalog](scripts/current_sdk.dart.in#L180) for an explicit v2
selection. Preserve the UUID, generation, digest and lengths. Refresh on
reconnect or changes. The [beta.28 catalog](lib/scenarios/recordings.dart#L49)
returns legacy metadata only. Listing never transfers or deletes audio.

## BLE sync

In the source preview, [install the plugin's native upload authorizer](NATIVE_UPLOAD.md).
It must validate owner, binding, the exact selection and transfer permission.
Keep credentials, ciphertext files, manifests and receipts native. Call
[syncEncrypted](scripts/current_sdk.dart.in#L195) only with an idle device,
no competing upload and a unique, journaled operation UUID.

```dart
await syncEncrypted(bound, selected, operationId: transferId,
    transport: BotaUploadTransport.ble);
```

Refresh the catalog after success. Reconcile interrupted work before retrying.
The [beta.28 retained-file handoff](lib/scenarios/recordings.dart#L98) is a
separate legacy workflow. Never downgrade a failed v2 transfer.

## Local Wi-Fi transfer

Use the source preview with compatible firmware, foreground hotspot access
and the [native upload integration](NATIVE_UPLOAD.md). Check on a real device.

**Keep Bluetooth connected.** Call [syncEncrypted](scripts/current_sdk.dart.in#L195)
with `BotaUploadTransport.localWifi`. Marked recordings require marker-capable
firmware, the matching authorization and native marker submission. Preserve
`markersRequired`. Offline handover cannot carry markers.

**Release Bluetooth after takeover.** For an ordinary recording with offline
delivery enabled, choose an app-private, non-backed-up index per account,
project and capture. Serialize writes. Supply an ownership check independent
of BLE and install the [delivery authorizer](NATIVE_UPLOAD.md#offline-handover).

```dart
final job = LocalDelivery(indexFile, accountIsCurrent, verifyDeliveryOwner);
await job.start(bound, selected, operationId, reconnect, showHandover);
```

[Start](scripts/local_delivery.dart.in#L61) reserves the capture and stops
automatic reconnect. A dropped BLE link during `pending` proves nothing.
Only `active` means authenticated takeover. The SDK handles release.
`pendingUpload` means the phone has durable local evidence.

On a cloud connection reopen the same index, even after app restart.
[Resume](scripts/local_delivery.dart.in#L105) does not require BLE.

```dart
final status = await job.resume(client);
if (status == BotaDeliveryStatus.pendingConfirmation) {
  await job.confirm(await reconnectAndVerifyOriginalBinding());
}
```

Use `wake: true` only on explicit retry. For `pendingUpload` or
`awaitPublication`, retain the journal and reconcile later. For
`needsDevice` or `needsReconciliation`, recheck the original owner and
device before proceeding. Respect `dormant` and `stopped`. On timeout or
unknown results keep the index and native evidence. Never start a parallel
transfer or infer success from disconnection.

## Delete recordings

After offline publication, [confirm](scripts/local_delivery.dart.in#L119)
uses a fresh verified connection and the original binding. Only `confirmed`
completes that operation. A cloud ID is insufficient.
The [v2 sync method](scripts/current_sdk.dart.in#L195) delegates receipt
verification and exact device confirmation to the SDK. Never issue a second
`confirm`. Verify the entry disappears on a refreshed catalog. Keep the device
copy on uncertain outcomes. An arbitrary delete command is unavailable.
The [beta.28 handoff](lib/scenarios/recordings.dart#L98) retains device data.

## Firmware update

For BLE in the source preview, pass the promoted release's UFW metadata and
a grant callback to [installFirmware](scripts/current_sdk.dart.in#L226).
Request a fresh grant inside that callback after native image verification.
Configure [firmwareSource](scripts/current_sdk.dart.in#L296) with the same release and
a trusted download host. Verify the reported version after reconnect. Never
log signed URLs or the grant.

For beta.28 use [FirmwareAssignment.queue](lib/scenarios/administration.dart#L149)
with an authenticated backend for Wi-Fi or 4G delivery. Suspend auto reconnect,
disconnect BLE and poll the exact device, assignment and release with a deadline.
After `reportedApplied`, reconnect and `verifyVersion`. Stop on replacement,
loss of ownership, failure or version mismatch.

## Device settings

[setStreaming](lib/scenarios/administration.dart#L238) reads current connection
settings, changes one flag, applies model normalization and reads back the
result. Verify the returned values. If the model or preferences are unknown,
preserve the original settings and stop.

## Heartbeat

On an authenticated host tick, [heartbeat](lib/scenarios/connection.dart#L128)
pairs fresh status and SDK presence with the current device ID and generation.
Your host supplies transport and checks the reply. Skip stale or absent
presence. The binding backend only demonstrates country synchronization.
With the [preview](scripts/preview.dart.in#L112), pass complete scoped heartbeat
responses to the SDK session through the panel's optional `heartbeats` stream.

## Logs and diagnostics

Use [logCounts](lib/scenarios/connection.dart#L159) with user consent and cancel
the subscription on exit. The source preview's
[diagnostics](scripts/current_sdk.dart.in#L266) relays a structured batch to
your authenticated server. Only acknowledge IDs accepted from that exact
batch. Leave unaccepted events on the device. Never log raw reports, network
names, credentials, grants or recording data.

## Appendix · Other languages

[Kotlin](../android-device-connect/SCENARIOS.md) · [Swift](../apple-device-connect/SCENARIOS.md) · [TypeScript](../react-native-device-connect/SCENARIOS.md)
