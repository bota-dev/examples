import type {
  BotaFactoryResetGrantRequest, DeviceStatus,
  FirmwareInfo, SdkClientContext,
} from '@bota.dev/react-native-app-sdk';
import { readClientPresenceObservation } from '@bota.dev/react-native-app-sdk/runtime';
import { checkBinding, checkLink, drain, exclusive, requireIdle, run, type Link } from './session.ts';

// Save one intent per approved server command and original owner. A reset
// removes all local recordings, including anything still waiting to upload.
type ResetIntent = Readonly<{
  deviceId: string;
  serialNumber: string;
  bindingGeneration: number;
  commandId: string;
}>;
type SavedReset = ResetIntent & { localRecordingsDeleted: number };

function checkIntent(link: Link, intent: ResetIntent) {
  if (!intent.commandId.trim() || intent.deviceId !== link.deviceId ||
      intent.serialNumber !== link.serialNumber || intent.bindingGeneration !== link.bindingGeneration) {
    throw new Error('Confirm the original reset intent and owner.');
  }
}

export function resetDevice(link: Link, approved: ResetIntent,
  grant: (request: BotaFactoryResetGrantRequest, signal: AbortSignal) => Promise<string>,
  persist: (record: SavedReset) => Promise<void>) {
  const intent = { ...approved };
  return run(link, async () => {
    checkIntent(link, intent);
    await requireIdle(link);
    const { commandId, bindingGeneration } = intent;
    const { device, signal, runtime } = link;
    const result = await runtime.sdk.factoryReset.factoryReset(device, { commandId, bindingGeneration },
      async request => {
        checkLink(link);
        if (request.serialNumber !== intent.serialNumber || request.commandId !== commandId ||
            request.bindingGeneration !== bindingGeneration || !request.nonce) {
          throw new Error('Reset request changed.');
        }
        const blob = await grant(request, signal);
        checkLink(link);
        return blob;
      }, async receipt => {
        // The SDK waits for the app to store this result before acknowledging.
        await persist({ ...intent, localRecordingsDeleted: receipt.localRecordingsDeleted });
      });
    if (result.commandId !== commandId || result.bindingGeneration !== bindingGeneration) {
      throw new Error('Reconcile the saved reset before continuing.');
    }
    return result;
  });
}

// A wiped device may be unprovisioned. Only resume a lost receipt with a
// durable result. Without a persister the SDK requires its existing journal.
export function resumeReset(link: Link, saved: SavedReset) {
  return exclusive(link, async () => {
    checkIntent(link, saved);
    if (!Number.isSafeInteger(saved.localRecordingsDeleted) || saved.localRecordingsDeleted < 0) {
      throw new Error('Missing persisted result.');
    }
    const result = await link.runtime.sdk.factoryReset.resumePendingFactoryReset(link.device, link.bindingGeneration);
    checkBinding(link);
    if (!result || result.commandId !== saved.commandId || result.bindingGeneration !== link.bindingGeneration) {
      throw new Error('Check the original reset with the server.');
    }
    return result;
  });
}

// Use only a trusted, model-matched, user-approved release. Preserve the SDK
// journal and never opt into restarting a transfer automatically.
export function installUpdate(link: Link, release: FirmwareInfo & { releaseId: string },
  issueGrant: (releaseId: string, signal: AbortSignal) => Promise<string>) {
  const firmware = { ...release };
  return run(link, async () => {
    const { device, runtime, signal } = link;
    if (!firmware.releaseId || !firmware.version || new URL(firmware.url).protocol !== 'https:') throw new Error('Invalid release.');
    const status = await requireIdle(link);
    if (status.flags.lowBattery) throw new Error('Charge the device before updating.');
    await runtime.client.ota.performUpdateWithRecovery(device, firmware, async () => {
      checkLink(link);
      const grant = await issueGrant(firmware.releaseId, signal);
      checkLink(link);
      return grant;
    });
    checkBinding(link);
    const installed = await runtime.readInstalledFirmwareVersion(link.serialNumber);
    if (installed !== firmware.version) throw new Error('Update not confirmed. Check again after reboot.');
    return installed;
  });
}

// Preserve cellular, upload order, heartbeat and power preferences.
export function setWifiEnabled(link: Link, enabled: boolean) {
  return run(link, async () => {
    const { device, runtime: { client: { devices } } } = link;
    const before = await devices.readConnectionSettings(device);
    checkLink(link);
    if (before.enabled_connections.wifi === enabled) return before;
    await requireIdle(link);
    await devices.writeConnectionSettings(device, {
      ...before, enabled_connections: { ...before.enabled_connections, wifi: enabled },
    });
    checkLink(link);
    const after = await devices.readConnectionSettings(device);
    checkLink(link);
    if (after.enabled_connections.wifi !== enabled) throw new Error('Setting not confirmed.');
    return after;
  });
}

// One tick of the host scheduler. Send a minimal observation, never raw modem info.
export function heartbeat(link: Link, post: (observation: {
  deviceId: string; bindingGeneration: number; firmwareVersion: string;
  batteryLevel: number; state: DeviceStatus['state']; clientContext: SdkClientContext & { binding_generation: number };
}, signal: AbortSignal) => Promise<void>) {
  return run(link, async () => {
    const { device, runtime: { client }, signal, deviceId, bindingGeneration } = link;
    const observation = await readClientPresenceObservation({
      deviceId: device.id, presence: client.clientPresence,
      isCurrent: () => !signal.aborted && client.devices.getConnectedDevices().includes(device),
      readStatus: () => client.devices.getStatus(device),
    });
    if (!observation) return false;
    checkLink(link);
    const { status: { state, batteryLevel }, clientContext } = observation;
    await post({ deviceId, bindingGeneration, firmwareVersion: device.firmwareVersion,
      batteryLevel, state, clientContext: {
        ...clientContext, binding_generation: bindingGeneration,
        session_id: clientContext.session_id.replace(
          /^([a-f0-9]{8})([a-f0-9]{4})([a-f0-9]{4})([a-f0-9]{4})([a-f0-9]{12})$/i, '$1-$2-$3-$4-$5'),
      } }, signal);
    checkLink(link);
    return true;
  });
}

// For a support view, count retained faults without exporting payloads or
// acknowledging any event. Reading a batch does not clear it.
export function diagnosticCounts(link: Link) {
  return run(link, async () => {
    const batch = await link.runtime.client.devices.readDiagnosticEvents(link.device);
    checkLink(link);
    const counts = new Map<string, number>();
    for (const { event_type } of batch.events) counts.set(event_type, (counts.get(event_type) ?? 0) + 1);
    return counts;
  });
}

// Call with permission during a bounded support session. The host aborts
// the observation on view exit, disconnect or expiry. Never log raw messages.
export function logCounts(link: Link, until: AbortSignal) {
  return run(link, async () => {
    const { runtime, device, signal } = link;
    if (until.aborted) throw new Error('Observation ended.');
    let live = 0, backlog = 0;
    const subscription = await runtime.sdk.logs.subscribe(device, event => {
      if (signal.aborted || until.aborted || !runtime.client.devices.getConnectedDevices().includes(device)) return;
      if (event.isBacklog) backlog++;
      else live++;
    });
    try {
      checkLink(link);
      await new Promise<void>(resolve => {
        function stop() {
          until.removeEventListener('abort', stop);
          signal.removeEventListener('abort', stop);
          resolve();
        }
        if (until.aborted || signal.aborted) return stop();
        until.addEventListener('abort', stop);
        signal.addEventListener('abort', stop);
      });
    } finally {
      await drain(link, () => subscription.remove());
    }
    checkLink(link);
    return { live, backlog };
  });
}
