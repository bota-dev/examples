import type { Backend } from './backend.ts';

/** The SDK calls this example uses. `client.devices` provides them. */
export interface Devices<D, C> {
  connect(device: D): Promise<C>;
  disconnect(device: C): Promise<void>;
  readPublicKey(device: C): Promise<string | null>;
  readAuthNonce(device: C): Promise<string | null>;
  isProvisioned(device: C): Promise<boolean>;
  provisionEnvelope(device: C, envelope: string, environment: 'production',
    options: { fetchDeprovisionGrant(nonce: string | null): Promise<string> }): Promise<void>;
  deprovision(device: C, grant: string): Promise<{ success: boolean; error?: string }>;
}
type Connected = { serialNumber: string; deviceType: string; firmwareVersion: string };

/** The device stored the credential, but the backend has not confirmed it yet. */
export class ConfirmPendingError extends Error {
  pairingId: string;
  constructor(pairingId: string) {
    super('The device is ready, but the backend did not answer. Finish pairing within 10 minutes.');
    this.pairingId = pairingId;
  }
}

const MODELS: Record<string, string> = { bota_pin: 'bota_pin', bota_pin_4g: 'bota_pin', bota_note: 'bota_note' };
const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const isUnknown = (error: unknown) => ['outcome_unknown', 'in_progress'].includes((error as { code?: string })?.code ?? '');

/** Repeats a step only when the backend may have done it. Those steps are safe to repeat. */
async function repeat<T>(step: () => Promise<T>, wait = pause): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try { return await step(); }
    catch (error) {
      if (!isUnknown(error) || attempt === 3) throw error;
      await wait(attempt * 2000);
    }
  }
}

/** The name in the scan list is only a hint. Check the serial number read from the device. */
export async function connectVerified<D, C extends Connected>(devices: Devices<D, C>, device: D, serial: string): Promise<C> {
  const connected = await devices.connect(device);
  if (connected.serialNumber === serial.trim()) return connected;
  await devices.disconnect(connected);
  throw new Error('This is a different device. Check the serial number.');
}

export async function pair<C extends Connected>(devices: Devices<never, C>, backend: Backend, device: C, wait = pause) {
  const model = MODELS[device.deviceType];
  if (!model) throw new Error('This example does not support this device model.');
  const publicKey = await devices.readPublicKey(device);
  if (!publicKey) throw new Error('This device has no public key. Update its firmware.');
  // The backend refuses a device that may still hold someone else's recordings.
  const hasCredential = await devices.isProvisioned(device);
  const started = await repeat(() => backend.start({
    serial_number: device.serialNumber, model, pk_d: publicKey, has_credential: hasCredential,
    ...(device.firmwareVersion ? { firmware_version: device.firmwareVersion } : {}),
  }), wait);
  try {
    // Resolves only after the device has stored the credential.
    await devices.provisionEnvelope(device, started.credential_envelope, 'production', {
      // Called only when the device still holds a credential from an unfinished pairing.
      fetchDeprovisionGrant: async (nonce) => {
        if (!nonce) throw new Error('Could not read the device nonce.');
        return (await backend.pairingGrant(started.pairing_id, nonce)).grant_blob;
      },
    });
  } catch (error) {
    // If this call fails too, the pairing expires by itself.
    await backend.abort(started.pairing_id).catch(() => {});
    throw error;
  }
  return finishPairing(backend, started.pairing_id, wait);
}

/** Never cancel here: the backend may already have confirmed the pairing. */
export async function finishPairing(backend: Backend, pairingId: string, wait = pause) {
  try { return await repeat(() => backend.confirm(pairingId), wait); }
  catch (error) { throw isUnknown(error) ? new ConfirmPendingError(pairingId) : error; }
}

/** Clears the pairing on the device first, then on the server. Recordings are kept. */
export async function unpair<C extends Connected>(devices: Devices<never, C>, backend: Backend, device: C, deviceId: string, wait = pause) {
  // After an interrupted unpair, the device may already be clear.
  if (await devices.isProvisioned(device)) {
    const nonce = await devices.readAuthNonce(device);
    if (!nonce) throw new Error('Could not read the device nonce.');
    const { grant_blob } = await backend.deviceGrant(deviceId, nonce);
    const result = await devices.deprovision(device, grant_blob);
    if (!result.success) throw new Error(`The device refused to unpair: ${result.error ?? 'unknown reason'}.`);
  }
  await repeat(() => backend.unpair(deviceId), wait);
}
