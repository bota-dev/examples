import type {
  BotaEncryptedUploadV2PendingRecording as Capture,
  BotaEncryptedUploadV2Recording, EncryptedUploadV2BackendOptions, EncryptedUploadV2SyncTarget,
} from '@bota.dev/react-native-app-sdk';
import { createBotaReactNativeJsRuntime, type BotaJsHostPorts,
  type BotaReactNativeJsRuntimeOptions, type JsV2Fetch } from '@bota.dev/react-native-app-sdk/runtime';
import { checkLink, drain, exclusiveBinding, requireIdle, run, type Binding, type Link } from './session.ts';

type Command = { action: 'start' } | { action: 'pause' | 'resume' | 'stop'; recordingUuid: string };

// The host collects consent and keeps an intent until a fresh activity read
// resolves it. Do not retry a timed-out command on another recording.
export function control(link: Link, command: Command,
  issueGrant: (request: Command, nonce: string, signal: AbortSignal) => Promise<string>) {
  const requested = { ...command };
  return run(link, async () => {
    const { device, runtime: { client: { devices } } } = link;
    const { action } = requested;
    if (action === 'start') await requireIdle(link);
    const activity = await devices.getRecordingActivity(device);
    checkLink(link);
    if (!activity) throw new Error('Recording activity unavailable.');
    if (action === 'start') {
      if (activity.state !== 'idle') throw new Error('Recording already active.');
    } else {
      if (!requested.recordingUuid || activity.recordingUuid !== requested.recordingUuid ||
          activity.state === 'idle') throw new Error('Selected recording changed.');
      if (action !== 'stop' && (!activity.pauseSupported ||
          activity.state !== (action === 'pause' ? 'recording' : 'paused'))) {
        throw new Error('Refresh available controls.');
      }
    }
    const check = () => checkLink(link);
    const grant = async (nonce: string | null, signal = link.signal) => {
      check();
      if (!nonce || signal.aborted) throw new Error('Recording authorization unavailable.');
      const blob = await issueGrant(requested, nonce, signal);
      check();
      return blob;
    };
    const result = action === 'start' ? await devices.requestStartRecording(device, grant)
      : action === 'stop' ? await devices.requestStopRecording(device, grant)
      : action === 'pause' ? await devices.requestPauseRecording(device, requested.recordingUuid, grant, check)
      : await devices.requestResumeRecording(device, requested.recordingUuid, grant, check);
    check();
    if (!result.success) throw new Error('Recording command refused. Refresh activity.');
    const after = await devices.getRecordingActivity(device);
    check();
    const expected = action === 'stop' ? 'idle' : action === 'pause' ? 'paused' : 'recording';
    if (after?.state !== expected || (action !== 'start' && action !== 'stop' &&
        after.recordingUuid !== requested.recordingUuid)) throw new Error('Recording change unconfirmed.');
    return after;
  });
}

// Use an authenticated, redirect-refusing HTTP port, private durable storage
// and the SDK's local Wi-Fi OS port where available. Configure the client once.
type Files = NonNullable<BotaJsHostPorts['files']>;
type TransferPorts = BotaJsHostPorts & Required<Pick<BotaJsHostPorts, 'signal' | 'checkScope'>> & {
  files: Files & Required<Pick<Files, 'flush'>>;
};
export function transferRuntime(ports: TransferPorts, fetch: JsV2Fetch,
  uploadFile: NonNullable<BotaReactNativeJsRuntimeOptions['uploadFile']>,
  mode: 'ble_control' | 'allow_handover' = 'ble_control') {
  const allow = mode === 'allow_handover';
  if (allow && (!ports.localWifi || !ports.randomBytes || !ports.files.inspectPrefix ||
      !ports.files.open || !fetch.supportsFileRange)) {
    throw new Error('Offline delivery requires local Wi-Fi and durable file range support.');
  }
  return createBotaReactNativeJsRuntime(ports, {
    backend: { fetch, relayLease: allow, localWifiHandover: allow }, uploadFile,
  });
}

async function list(link: Link) {
  const entries = await link.runtime.sdk.recordings.listPendingRecordings(link.device);
  checkLink(link);
  return entries;
}

export function catalog(link: Link) {
  return run(link, async () => {
    await requireIdle(link);
    return list(link);
  });
}

// Re-read the original selection. Only the SDK's v2 entries include all of
// these fields. Legacy entries need their own integration.
function sameCapture(entry: Awaited<ReturnType<typeof list>>[number], selected: Capture): entry is Capture {
  return 'ciphertextSha256' in entry && entry.uuid === selected.uuid &&
    entry.generation === selected.generation && entry.ciphertextSha256 === selected.ciphertextSha256 &&
    entry.ciphertextLength === selected.ciphertextLength && entry.markersRequired === selected.markersRequired &&
    entry.plaintextLength === selected.plaintextLength && entry.storageFormat === selected.storageFormat &&
    entry.startedAtMs === selected.startedAtMs && entry.durationMs === selected.durationMs;
}

type Recovery = Pick<EncryptedUploadV2SyncTarget, 'pendingCreate' | 'priorUpload' | 'onHandoverState'> & {
  reserve: (capture: Capture, transport: 'ble' | 'local_wifi', signal: AbortSignal) => Promise<void>;
  allowCreate: boolean;
  onRecoveryState: NonNullable<EncryptedUploadV2SyncTarget['onRecoveryState']>;
};

export function syncCapture(link: Link, selected: Capture, transport: 'ble' | 'local_wifi',
  account: Omit<EncryptedUploadV2BackendOptions, 'signal'>, recovery: Recovery) {
  const snapshot = { ...selected };
  const config = { ...account };
  const target = { ...recovery };
  return run(link, async () => {
    const { runtime, device, signal, deviceId, bindingGeneration } = link;
    await requireIdle(link);
    const matches = (await list(link)).filter(row => row.uuid === snapshot.uuid);
    const [entry] = matches;
    if (matches.length !== 1 || !entry || !sameCapture(entry, snapshot)) throw new Error('Select the original pending capture.');
    if (target.onHandoverState && (transport !== 'local_wifi' || entry.markersRequired)) {
      throw new Error('Handover requires an ordinary local Wi-Fi recording.');
    }
    if (transport === 'local_wifi') {
      const supported = await runtime.supportsLocalWifiHandoff(device, signal, entry.markersRequired);
      checkLink(link);
      if (!supported) throw new Error('Local Wi-Fi handoff unavailable.');
    }
    // Persist intent and verify exclusive ownership for this route. Loss of BLE
    // cannot establish that an earlier device-owned upload stopped.
    await target.reserve({ ...entry }, transport, signal);
    await requireIdle(link);
    const { startedAt, durationMs, ...metadata } = entry;
    const recording: BotaEncryptedUploadV2Recording = {
      ...metadata, startedAtMs: entry.startedAtMs ?? String(startedAt.getTime()), durationMs: String(durationMs),
    };
    const backend = runtime.createEncryptedUploadV2Backend({ ...config, signal });
    try {
      // A successful SDK sync includes signed receipt delivery and device
      // confirmation. A pending response or a cloud ID alone cannot clear audio.
      return await backend.sync(device, recording, {
        deviceId, bindingGeneration, signal, transport,
        allowCreate: target.allowCreate, onRecoveryState: target.onRecoveryState,
        onHandoverState: target.onHandoverState,
        pendingCreate: target.pendingCreate, priorUpload: target.priorUpload,
      });
    } finally {
      await drain(link, () => backend.dispose());
    }
  });
}

type Account = Omit<EncryptedUploadV2BackendOptions, 'signal'>;

// Run one pass in the original private namespace. A background timer passes
// false for wake. User action or restored internet can wake a dormant delivery.
export function resumeDeliveries(binding: Binding, account: Account, wake: boolean,
  shouldResume: (captureKey: string) => Promise<boolean>) {
  const { runtime, deviceId, bindingGeneration, signal } = binding;
  const config = { ...account, signal };
  return exclusiveBinding(binding, async () => {
    const backend = runtime.createEncryptedUploadV2Backend(config);
    try {
      if (!backend.resumeLocalWifiDeliveries) throw new Error('Offline recovery unavailable.');
      return await backend.resumeLocalWifiDeliveries({
        deviceId, bindingGeneration, signal, wake, shouldResume,
      });
    } finally {
      await drain(binding, () => backend.dispose());
    }
  });
}

type Delivery = Awaited<ReturnType<typeof resumeDeliveries>>[number];

// Reconnect first. Resolve selected and recovery from the same private owner
// journal as delivery.captureKey. The SDK verifies the original receipt.
export async function confirmDelivery(link: Link, selected: Capture, delivery: Delivery,
  account: Account, recovery: Omit<Recovery, 'allowCreate' | 'onHandoverState' | 'pendingCreate'>) {
  if (delivery.state !== 'pending_confirmation' || selected.markersRequired ||
      delivery.uuid !== selected.uuid || delivery.generation !== selected.generation) {
    throw new Error('Expected the same pending ordinary recording.');
  }
  return syncCapture(link, selected, 'local_wifi', account, {
    reserve: recovery.reserve, onRecoveryState: recovery.onRecoveryState,
    priorUpload: recovery.priorUpload, allowCreate: false,
  });
}
