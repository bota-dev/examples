# TypeScript examples for React Native

[Run the sample](README.md#run) · [Integration setup](#integration-setup)

| Area | Examples |
| --- | --- |
| Devices | [Scan and connect](#scan-and-connect) · [Bind a device](#bind-a-device) · [Unbind a device](#unbind-a-device) · [Auto reconnect](#auto-reconnect) · [Device status](#device-status) · [Factory reset](#factory-reset) |
| Wi-Fi | [Scan Wi-Fi](#scan-wi-fi) · [Join Wi-Fi](#join-wi-fi) · [Saved networks](#saved-networks) · [Wi-Fi status](#wi-fi-status) |
| Recordings | [Recording controls](#recording-controls) · [Recording catalog](#recording-catalog) · [BLE sync](#ble-sync) · [Local Wi-Fi transfer](#local-wi-fi-transfer) · [Delete recordings](#delete-recordings) |
| Firmware and operations | [Firmware update](#firmware-update) · [Device settings](#device-settings) · [Heartbeat](#heartbeat) · [Logs and diagnostics](#logs-and-diagnostics) |

## Integration setup

Use the [connection app](README.md#run) for discovery. Run the separate
[binding app and backend](../../end-to-end/device-binding/README.md#run-the-backend)
for pairing and Wi-Fi. The other sections link to TypeScript functions for a host
app using the **2.0.0-beta.28** JavaScript runtime. The connection app never
invokes them automatically. Check them with `npm run typecheck` and `npm test`
after [installation](README.md#run). [Tests](scenarios.test.mjs) use simulated
devices and server callbacks.

### Use a verified session

Use one configured runtime per account, project and environment. The
[secure Bluetooth setup](../../end-to-end/device-binding/app/bota.ts) shows the
platform permissions and protected link. Retain the runtime as well as its client.
Replace its in-memory storage with durable private storage for upload, firmware
and reset recovery. Use the [transfer setup](recordings.ts#L62) for encrypted sync.

After the server confirms ownership of the verified serial, capture a
[link](session.ts). Supply the server ID and generation from that lookup.

```ts
const lifetime = new AbortController();
const link = Object.freeze({
  runtime, device, serialNumber: verifiedSerial, signal: lifetime.signal,
  deviceId: owner.device_id, bindingGeneration: owner.binding_generation,
});
const status = await deviceStatus(link);
```

Create the abort controller before configuring the runtime. Pass its signal to the host ports. Abort the lifetime on logout,
revocation or a change of project, device or selection. Discard the old link on
reconnect. Recheck the binding and capture the new SDK device. Stop observers,
await pending work and destroy the old client before replacing a runtime.

Your app supplies consent, a durable intent before each write, and callbacks for
authenticated HTTPS, authorization, storage and scheduling. The example pairing
server only provides [these routes](../../end-to-end/device-binding/README.md#backend-routes).
Keep API keys on your server. Reconcile unresolved intents by their saved identity.
Never issue a second command to find out whether the first one worked.

## Scan and connect

Run [App.tsx](App.tsx), grant Bluetooth access and select a candidate.
[connectVerified](identity.ts) checks the serial read over Bluetooth. A mismatch
disconnects the candidate. Check the label and scan again.

## Bind a device

Start with [pair](../../end-to-end/device-binding/app/pairing.ts#L48). Read the
public key and credential state. The server prepares the attempt and sends an
encrypted envelope. Provision it and confirm the same attempt. Expect a server
device ID and binding generation. On a lost confirmation retain the pairing ID
and call [finishPairing](../../end-to-end/device-binding/app/pairing.ts#L77).
Do not abort a possibly confirmed pairing.

## Unbind a device

Get explicit approval for the current device. [unpair](../../end-to-end/device-binding/app/pairing.ts#L83)
obtains a fresh nonce and grant, removes the device credential and then releases
the server binding. Refusal stops the operation. Check both sides after an
interruption. The recordings stay on the device.

## Auto reconnect

After verifying ownership, call [autoReconnect](session.ts#L73) with the bound
serial and a state observer. Await its returned cleanup function before manual
disconnect or switching devices. On a new connection repeat the ownership lookup
and [Wi-Fi session setup](../../end-to-end/device-binding/app/App.tsx#L139).
A connected radio alone grants no access.

## Device status

Call [deviceStatus](session.ts#L97) for current battery, storage, operating state
and pending count. Clear the display on disconnect. A stale link or unconfirmed
pairing rejects the read. The [read-only app](App.tsx) also shows basic status
before pairing.

## Factory reset

**Erases local recordings.** Only call [resetDevice](operations.ts#L25) after the
user approves that exact serial, the server authorizes a
[dedicated reset command](https://docs.bota.dev/api-reference/devices/factory-reset-grant)
and the app saves the command ID. Persist the result durably under the original
command before the SDK sends its receipt. If interrupted, use
[resumeReset](operations.ts#L57) with the original owner and the already saved
result. Without that result, stop and reconcile with the server. The SDK must
also find its own pending journal. Never repeat a wipe on timeout or refusal.

## Scan Wi-Fi

In the binding app, [create a session](../../end-to-end/device-binding/app/App.tsx#L99)
for the current binding. Call [scan](../../end-to-end/device-binding/app/wifi.ts)
to see nearby networks from the device. An empty result can mean no visible
networks. Check the country result and Bluetooth connection before retrying.

## Join Wi-Fi

Use [WiFiPanel](../../end-to-end/device-binding/app/WiFiPanel.tsx) and
[wifiFor](../../end-to-end/device-binding/app/wifi.ts#L42). The session consumes
the pairing confirmation or refreshes the signed project country on reconnect.
Pass the SSID and password to `connect` on the phone. Verify association with
`status`. If country delivery fails, keep the pairing and stop the join.
The [beta.28 compatibility path](../../end-to-end/device-binding/app/legacyWifi.ts)
runs only when the SDK session factory is absent. Never run both paths.
See the [walkthrough](../../end-to-end/device-binding/README.md#wi-fi-setup).

On a verified reconnect, use the runtime from [bota.ts](../../end-to-end/device-binding/app/bota.ts).
The example wrapper passes the authenticated backend and current binding to the
SDK. For a new pairing, pass the full confirmation to `onBound` in place of
`onReconnect`.

```ts
const wifi = wifiFor(bota.client.devices, backend, device, owner,
  onApplied, isCurrent, bota.setupSession);
try {
  await wifi.onReconnect();
  await wifi.connect({ ssid, password });
  const status = await wifi.status(); // Check association with the selected SSID.
} finally {
  wifi.close();
}
```

## Saved networks

Call [saved](../../end-to-end/device-binding/app/wifi.ts) for a capability-checked
snapshot. Use `connect({ ssid, useSaved: true })` without entering a password.
Confirm removal with the user before calling `forget` on a removable personal
entry from that snapshot. Reload after a stale reference or a successful removal.

## Wi-Fi status

[Read the device status](../../end-to-end/device-binding/app/WiFiPanel.tsx#L26)
after a join or disconnect. A successful grant alone does not establish an
association. If a response is lost, read status again before submitting credentials.

## Recording controls

With recording consent and a journaled action, call [control](recordings.ts#L13)
with `{ action: 'start' }`. Read the current recording UUID before pause, resume
or stop. Each action requests a separate grant. Check the resulting activity.
If a transition is unsupported or the recording changes, refresh the controls.

## Recording catalog

Call [catalog](recordings.ts#L81) on an idle device. Keep the returned metadata
for the selection. Distinguish encrypted V2 entries by `ciphertextSha256`.
Refresh if the device or selection changes. A listing transfers no audio.

## BLE sync

Configure [transferRuntime](recordings.ts#L62) with secure BLE, private persistence,
a durable file port with `flush`, a redirect-refusing HTTP adapter and the upload callback. Use an
authenticated V2 proxy with fresh app access tokens. Reserve one exact capture
for a single transport before [syncCapture](recordings.ts#L104).

```ts
const result = await syncCapture(link, selected, 'ble', account, {
  reserve: reserveExactCapture, allowCreate: isNewCapture,
  onRecoveryState: persistRecoveryState,
});
```

Save the recovery state for that binding and capture before continuing.
When resuming an existing upload, set `allowCreate: false` and preserve any
known `priorUpload` or uncertain `pendingCreate` from the same journal. Do not
start a second upload after a timeout. A resolved sync returns a recording ID.

## Local Wi-Fi transfer

Use the phone's native hotspot port and a verified connection to the selected
device. Keep exclusive ownership through cleanup. [Joining a router](#join-wi-fi)
is a separate task. Choose the route from the current [catalog](#recording-catalog).

### Marked recordings

Keep Bluetooth connected. Use the original `markersRequired` value, including
when the visible highlight count is zero. [syncCapture](recordings.ts#L104)
checks the separate marker capability before reserving the transfer. The SDK
obtains the marked authorization, saves the seal and ordered pages before
opening the hotspot, and requires the marked receipt and device confirmation.
If the device cannot transfer markers, keep the source and reconcile any
existing owner before offering BLE. Never strip the flag to force Wi-Fi.

```ts
if (selected.markersRequired) {
  await syncCapture(link, selected, 'local_wifi', account, {
    reserve, allowCreate, onRecoveryState,
  });
}
```

### Offline handover

For **one ordinary managed recording** on qualified firmware and a Dashboard
proxy, opt into renewable leases and handover when [creating the runtime](recordings.ts#L62).
The default keeps BLE. Install the native port with pinned POST and cancellable
GET support, secure randomness, private durable storage with prefix inspection,
and an authenticated fetch port with file ranges. The server must offer
`lease_supported` and `offline_delivery_v1`. This example's pairing server
does not provide the upload routes.

```ts
const runtime = transferRuntime(ports, fetchV2, uploadFile, 'allow_handover');
// Connect with this runtime. Persist the original capture and owner in reserve.
if (!selected.markersRequired) {
  await syncCapture(link, selected, 'local_wifi', account, {
    reserve, allowCreate, onRecoveryState,
    onHandoverState(state) {
      showStatus(state === 'active' ? 'Bluetooth can disconnect' : 'Keep Bluetooth connected');
    },
  });
}
```

Only `active` permits BLE release. During `pending` keep the hotspot and
suspend competing reconnects. If the device uses the BLE-controlled route
there is no active callback. A lost response, cancellation or hotspot loss
leaves the original owner pending until reconciled.

### Resume and confirm

After restart, recreate the runtime with the same private namespace. Use
[resumeDeliveries](recordings.ts#L151) without a BLE connection. Filter by
the capture keys owned by this account and binding. Pass `true` on user action
or restored internet and `false` for a timer. Keep the journal on failure.

```ts
const rows = await resumeDeliveries(binding, account, true, ownsCapture);
for (const delivery of rows) {
  if (delivery.state !== 'pending_confirmation') continue;
  const original = await journal.read(delivery.captureKey);
  const link = await reconnectVerified(binding);
  await confirmDelivery(link, original.capture, delivery, account, original.recovery);
}
```

`needs_device` requires the original recording on trusted BLE. For
`pending_upload`, `needs_reconciliation` or `await_publication`, keep the
existing owner for a later pass. Respect `dormant` and `stopped`. After
publication, [confirmDelivery](recordings.ts#L172) disables creation and
resumes the SDK's signed receipt flow. Refresh the catalog after confirmation.

## Delete recordings

**SDK-confirmed cleanup only.** The [V2 sync call](recordings.ts#L104) waits for
the SDK to validate the signed receipt and confirm the exact source. If the
state is `awaiting_device_confirmation`, resume that upload with creation disabled.
Refresh the catalog to verify removal. Neither a cloud ID nor a transcript
permits a manual delete.

## Firmware update

For Bluetooth, configure the file port and a network port with `registerDownload` on the runtime.
Use [installUpdate](operations.ts#L74) with the approved release ID, trusted
HTTPS UFW download, size, SHA-256 and version for this model. Request a
[Bluetooth grant](https://docs.bota.dev/api-reference/firmware/ota-grant)
on your server for that same release. Confirm power, user
approval and the saved assignment first. The SDK fetches the release grant at
transfer time and handles reboot recovery. Verify the version after reconnect.
If the old version remains, reconcile the update before approving a restart.

## Device settings

[setWifiEnabled](operations.ts#L96) reads settings, changes just the Wi-Fi flag
and verifies the result. Leave the other preferences intact. If readback fails,
reread the device before acting again.

## Heartbeat

Call [heartbeat](operations.ts#L115) from your existing scheduler. The SDK checks
that the presence session remains the same around a fresh status read.
The host callback sends a minimal observation for the verified binding.
A changed session skips the report. Use the Wi-Fi session for country delivery.

## Logs and diagnostics

After support consent, use [logCounts](operations.ts#L154) with a short-lived
abort signal. Abort on timeout, disconnect or screen exit and await removal
before continuing. It returns separate counts for live and past messages.

Call [diagnosticCounts](operations.ts#L142) to group
retained faults by type. Keep raw logs and signatures private. The counts do
not acknowledge events. If diagnostics are unavailable, leave the batch intact.

## Appendix · Other languages

[Kotlin](../android-device-connect/SCENARIOS.md) · [Swift](../apple-device-connect/SCENARIOS.md) · [Dart](../flutter-device-connect/SCENARIOS.md)
