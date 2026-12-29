import type { ConnectedDevice } from '@bota.dev/react-native-app-sdk';
import type { BotaReactNativeJsRuntime } from '@bota.dev/react-native-app-sdk/runtime';

// Take an immutable snapshot of the authenticated server binding. Abort on
// logout, selection change or revocation, including a rebind of the same serial.
export type Binding = Readonly<{
  runtime: BotaReactNativeJsRuntime;
  serialNumber: string;
  deviceId: string; // Server ID, never the Bluetooth ID.
  bindingGeneration: number;
  signal: AbortSignal;
}>;
export type Link = Binding & { readonly device: ConnectedDevice };

export function checkBinding(b: Binding) {
  if (b.signal.aborted || !b.serialNumber.trim() || !b.deviceId.trim() ||
      !Number.isSafeInteger(b.bindingGeneration) || b.bindingGeneration < 1) {
    throw new Error('Refresh the authenticated binding.');
  }
}

export function checkLink(link: Link) {
  checkBinding(link);
  if (link.device.serialNumber !== link.serialNumber ||
      !link.runtime.client.devices.getConnectedDevices().includes(link.device)) {
    throw new Error('Verify the current connection again.');
  }
}

// One in-flight action per client. Do not admit a new owner until cleanup ends.
const failedCleanup = new WeakSet<Binding['runtime']['client']>();
const busy = new WeakSet<Binding['runtime']['client']>();
export async function exclusive<T>(link: Link, action: () => Promise<T>) {
  checkLink(link);
  return exclusiveBinding(link, action);
}

// Recovery and connected actions share ownership even when BLE is absent.
export async function exclusiveBinding<T>(link: Binding, action: () => Promise<T>) {
  checkBinding(link);
  const client = link.runtime.client;
  if (failedCleanup.has(client)) throw new Error('Previous cleanup failed. Close the client.');
  if (busy.has(client)) throw new Error('Wait for the current action.');
  busy.add(client);
  try {
    const result = await action();
    checkBinding(link); // An approved OTA reboot or a Wi-Fi handoff can replace the link.
    return result;
  } finally {
    busy.delete(client);
  }
}

export function run<T>(link: Link, action: () => Promise<T>) {
  return exclusive(link, async () => {
    const paired = await link.runtime.client.devices.isProvisioned(link.device);
    checkLink(link);
    if (!paired) throw new Error('Pairing unconfirmed.');
    return action();
  });
}

export async function requireIdle(link: Link) {
  checkLink(link);
  const status = await link.runtime.client.devices.getStatus(link.device);
  checkLink(link);
  if (status.state !== 'idle' || status.flags.syncActive !== false) {
    throw new Error('Wait for an idle device without an active transfer.');
  }
  return status;
}

export function autoReconnect(b: Binding, show: (state: string) => void) {
  checkBinding(b);
  const devices = b.runtime.client.devices;
  const observer = devices.onAutoReconnectStateChanged((serial, state) => {
    if (serial === b.serialNumber && !b.signal.aborted) show(state);
  });
  try {
    devices.enableAutoReconnect(b.serialNumber);
  } catch (error) {
    observer.remove();
    throw error;
  }
  const stop = () => {
    observer.remove();
    devices.disableAutoReconnect();
  };
  b.signal.addEventListener('abort', stop, { once: true });
  return async () => {
    b.signal.removeEventListener('abort', stop);
    observer.remove();
    await devices.pauseAutoReconnect();
  };
}

export function deviceStatus(link: Link) {
  return run(link, async () => {
    const status = await link.runtime.client.devices.getStatus(link.device);
    checkLink(link);
    return status;
  });
}

// Keep the client quarantined if subscription or transfer cleanup fails.
export async function drain(link: Binding, dispose: () => Promise<void>) {
  try { await dispose(); }
  catch (error) {
    failedCleanup.add(link.runtime.client);
    throw error;
  }
}
