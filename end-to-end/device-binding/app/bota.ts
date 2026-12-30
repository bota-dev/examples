import * as Runtime from '@bota.dev/react-native-app-sdk/runtime';
import { getRandomBytes } from 'expo-crypto';
import { PermissionsAndroid, Platform, TurboModuleRegistry, type TurboModule } from 'react-native';
import { BleManager } from 'react-native-ble-plx';

/** Creates the SDK client. It refuses to talk to a device over an unprotected Bluetooth link. */
export function createBota() {
  const bluetooth = new BleManager();
  const lifetime = new AbortController();
  // Binding needs no saved SDK state. Use durable storage before you add recording sync.
  const memory = new Map<string, any>();
  const { client } = Runtime.createBotaReactNativeJsRuntime({
    apiVersion: 1,
    platform: Platform.OS,
    signal: lifetime.signal,
    ble: Runtime.createSecureBlePlxPort(bluetooth, {
      platform: Platform.OS,
      bonding: TurboModuleRegistry.get<TurboModule & Runtime.BleBondingBridge>('BotaBleSecurity'),
    }),
    persistence: {
      namespace: 'device-binding-example',
      load: async (key) => memory.get(key) ?? null,
      save: async (key, value) => { memory.set(key, value); },
      remove: async (key) => { memory.delete(key); },
    },
    randomBytes: getRandomBytes,
  });
  return {
    client,
    setupSession: Reflect.get(Runtime, 'createWiFiSetupSession'),
    async destroy() {
      lifetime.abort();
      await client.destroy();
      await bluetooth.destroy();
    },
  };
}

export async function requestBluetoothPermission() {
  if (Platform.OS !== 'android') return;
  const { BLUETOOTH_SCAN, BLUETOOTH_CONNECT, ACCESS_FINE_LOCATION } = PermissionsAndroid.PERMISSIONS;
  const needed = Number(Platform.Version) >= 31 ? [BLUETOOTH_SCAN, BLUETOOTH_CONNECT] : [ACCESS_FINE_LOCATION];
  const answers = await PermissionsAndroid.requestMultiple(needed);
  if (needed.some((name) => answers[name] !== PermissionsAndroid.RESULTS.GRANTED)) {
    throw new Error('Allow Bluetooth for this app in the phone settings.');
  }
}
