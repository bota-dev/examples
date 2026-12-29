import type {
  ConnectedDevice, CountryConfigurationResult, SavedWiFiResult, WiFiConfigResult, WiFiCredentials, WiFiStatusInfo, DeviceWiFiScanResult, SavedWiFiTarget,
} from '@bota.dev/react-native-app-sdk';
import type { BotaReactNativeJsRuntime } from '@bota.dev/react-native-app-sdk/runtime';
import type { Backend, Ownership } from './backend.ts';

import { WiFiError } from './wifiError.ts';
import { legacySetup } from './legacyWifi.ts';

type Devices = BotaReactNativeJsRuntime['client']['devices'];
type SavedList = NonNullable<SavedWiFiResult['list']>;
export type Profiles = SavedList & { canForget: boolean };

export { WiFiError };
function requireSuccess(result: WiFiConfigResult | SavedWiFiResult) {
  if (result.success) return;
  if (result.error === 'auth_failed') throw new WiFiError('The network rejected the credentials. Check the password.');
  if (result.error === 'stale_profile') throw new WiFiError('Saved networks changed. Refresh the list.');
  throw new WiFiError('The device refused this Wi-Fi operation. Check status before trying again.');
}

type Confirmation = Awaited<ReturnType<Backend['confirm']>>;
export interface Setup {
  onBound(response: Confirmation): Promise<unknown>;
  onReconnect(): Promise<unknown>;
  scan(): Promise<DeviceWiFiScanResult>;
  connect(ssid: string, password: string): Promise<WiFiConfigResult>;
  connectSaved(ssid: string): Promise<WiFiConfigResult>;
  disconnect(): Promise<WiFiConfigResult>;
  status(): Promise<WiFiStatusInfo>;
  listSaved(): Promise<SavedWiFiResult>;
  forget(target: SavedWiFiTarget): Promise<SavedWiFiResult>;
  close(): void;
}

type SetupFactory = (options: {
  devices: Devices; device: ConnectedDevice; deviceId: string; bindingGeneration: number;
  post: Backend['post']; isCurrent: () => boolean; onApplied: (value: CountryConfigurationResult) => void;
}) => Setup;

/** Create once per verified connection. The SDK handles the country and one-shot grants. */
export function wifiFor(devices: Devices, backend: Backend, device: ConnectedDevice, owner: Ownership,
  onApplied: (value: CountryConfigurationResult) => void, isCurrent = () => true, factory?: SetupFactory) {
  let closed = false;
  const current = () => !closed && isCurrent() && devices.getConnectedDevices().includes(device);
  function check() {
    if (!current()) throw new WiFiError('Connection lost. Reconnect to check status.');
    if (owner.state !== 'yours') throw new WiFiError('Check the pairing before Wi-Fi setup.');
  }
  const setup = factory && owner.state === 'yours'
    ? factory({ devices, device, deviceId: owner.device_id, bindingGeneration: owner.binding_generation,
        post: backend.post, isCurrent: current, onApplied })
    : legacySetup(devices, backend, device, owner, onApplied, current);

  async function observe<T>(operation: () => Promise<T>) {
    check();
    const result = await operation();
    check();
    return result;
  }
  return {
    close() { closed = true; setup.close(); },
    onBound(confirmation: Confirmation) {
      if (owner.state !== 'yours' || confirmation.state !== 'paired' ||
          confirmation.device_id !== owner.device_id || confirmation.binding_generation !== owner.binding_generation) {
        throw new WiFiError('Pairing changed. Reconnect to check ownership.');
      }
      return observe(() => setup.onBound(confirmation));
    },
    onReconnect: () => observe(() => setup.onReconnect()),
    async scan() { return (await observe(() => setup.scan())).networks; },
    async connect(network: WiFiCredentials | { ssid: string; useSaved: true }) {
      if (!network.ssid) throw new WiFiError('Enter a network name.');
      requireSuccess(await observe(() => 'useSaved' in network
        ? setup.connectSaved(network.ssid) : setup.connect(network.ssid, network.password)));
    },
    async disconnect() { requireSuccess(await observe(() => setup.disconnect())); },
    status: () => observe(() => setup.status()),
    async saved(): Promise<Profiles> {
      const capabilities = await observe(() => devices.readSavedWiFiCapabilities(device.id));
      if (!capabilities.list) throw new WiFiError('This firmware cannot list saved networks.');
      const result = await observe(() => setup.listSaved());
      requireSuccess(result);
      if (!result.list) throw new WiFiError('No saved profile snapshot. Refresh the list.');
      return { ...result.list, canForget: capabilities.forget };
    },
    async forget(list: Profiles, network: Profiles['networks'][number]) {
      if (!list.canForget || !list.networks.includes(network) || !network.canForget || network.source !== 'personal') {
        throw new WiFiError('Choose a removable personal network from the latest list.');
      }
      requireSuccess(await observe(() => setup.forget({
        snapshotId: list.snapshotId, ref: network.ref, ssid: network.ssid,
      })));
    },
  };
}
