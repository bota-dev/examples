import { useEffect, useRef, useState } from 'react';
import { Alert, Button, ScrollView, Text, TextInput } from 'react-native';
import type { ConnectedDevice, DiscoveredDevice } from '@bota.dev/react-native-app-sdk';
import { createBackend, type Ownership } from './backend';
import { createBota, requestBluetoothPermission } from './bota';
import { ConfirmPendingError, connectVerified, finishPairing, pair, unpair } from './pairing';

export default function App() {
  const bota = useRef<ReturnType<typeof createBota> | null>(null);
  const [address, setAddress] = useState('http://127.0.0.1:8788');
  const [token, setToken] = useState('');
  const [serial, setSerial] = useState('');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<DiscoveredDevice[]>([]);
  const [device, setDevice] = useState<ConnectedDevice | null>(null);
  const [ownership, setOwnership] = useState<Ownership | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [message, setMessage] = useState('Starting Bluetooth…');

  useEffect(() => {
    let active = true;
    const clear = () => { setDevice(null); setOwnership(null); };
    void (async () => {
      try {
        await requestBluetoothPermission();
        if (!active) return;
        const { client } = bota.current = createBota();
        await client.configure({ environment: 'production', logLevel: 'error' });
        if (!active) return;
        client.devices.on('deviceDiscovered', (item) => {
          if (active) setFound((old) => [...old.filter((x) => x.id !== item.id), item]);
        });
        client.devices.on('connectionStateChanged', (_id, state) => {
          if (active && state === 'disconnected') clear();
        });
        client.on('bluetoothStateChanged', (state) => {
          if (!active) return;
          setReady(state === 'poweredOn');
          if (state !== 'poweredOn') clear();
        });
        setReady(client.isBluetoothReady);
        setMessage('Enter the values above, then search for your device.');
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : 'Bluetooth could not start.');
      }
    })();
    return () => {
      active = false;
      void bota.current?.destroy().catch(() => {});
      bota.current = null;
    };
  }, []);

  async function run(progress: string, action: (client: ReturnType<typeof createBota>['client']) => Promise<string>) {
    if (busy || !bota.current) return;
    setBusy(true);
    setMessage(progress);
    try { setMessage(await action(bota.current.client)); }
    catch (error) {
      if (error instanceof ConfirmPendingError) setPendingId(error.pairingId);
      setMessage(error instanceof Error ? error.message : 'Something went wrong.');
    } finally { setBusy(false); }
  }

  const backend = () => createBackend(address, token);
  const refresh = async (serialNumber: string) => setOwnership(await backend().lookup(serialNumber));

  const search = () => run('Searching for 10 seconds…', async (client) => {
    backend(); // Check the address and token before using Bluetooth.
    setFound([]);
    await client.devices.startScan({ timeout: 10_000 });
    return 'Choose your device.';
  });

  const connect = (item: DiscoveredDevice) => run('Connecting. Accept the Bluetooth request if your phone shows one.', async (client) => {
    client.devices.stopScan();
    const connected = await connectVerified(client.devices, item, serial);
    setDevice(connected);
    setFound([]);
    await refresh(connected.serialNumber);
    return 'Connected. The serial number matches.';
  });

  const startPairing = (connected: ConnectedDevice) => run('Pairing. Keep the device close.', async (client) => {
    await pair(client.devices, backend(), connected);
    setPendingId(null);
    await refresh(connected.serialNumber);
    return 'Paired. The device is yours.';
  });

  const finish = (pairingId: string) => run('Finishing…', async () => {
    try { await finishPairing(backend(), pairingId); }
    catch (error) {
      if (!(error instanceof ConfirmPendingError)) setPendingId(null);
      throw error;
    }
    setPendingId(null);
    if (device) await refresh(device.serialNumber);
    return 'Paired. The device is yours.';
  });

  const startUnpairing = (connected: ConnectedDevice, deviceId: string) => Alert.alert(
    'Unpair this device?', 'Recordings stay on the device. This is not a factory reset.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Unpair', style: 'destructive', onPress: () => void run('Unpairing. Keep the device close.', async (client) => {
        await unpair(client.devices, backend(), connected, deviceId);
        await refresh(connected.serialNumber);
        return 'Unpaired. Recordings were kept.';
      }) },
    ]);

  const input = { borderWidth: 1, borderColor: '#888', borderRadius: 6, padding: 12 };
  const editable = !busy && !device && !pendingId;
  return (
    <ScrollView contentContainerStyle={{ padding: 24, paddingTop: 60, gap: 14 }} keyboardShouldPersistTaps="handled">
      <Text style={{ fontSize: 28, fontWeight: 'bold' }}>Pair a Bota device</Text>
      <Text>Backend address</Text>
      <TextInput accessibilityLabel="Backend address" value={address} onChangeText={setAddress} editable={editable}
        autoCapitalize="none" autoCorrect={false} style={input} />
      <Text>App token</Text>
      <TextInput accessibilityLabel="App token" value={token} onChangeText={setToken} editable={editable}
        autoCapitalize="none" autoCorrect={false} secureTextEntry style={input} />
      <Text>Serial number on your device</Text>
      <TextInput accessibilityLabel="Serial number" value={serial} onChangeText={setSerial} editable={editable}
        autoCapitalize="characters" autoCorrect={false} style={input} />
      <Text accessibilityLiveRegion="polite" selectable style={{ fontWeight: 'bold' }}>{message}</Text>
      {pendingId && <Button title="Finish pairing" disabled={busy} onPress={() => void finish(pendingId)} />}
      {!device && !pendingId && <Button title="Search" disabled={!ready || busy || !serial.trim()} onPress={() => void search()} />}
      {!device && !pendingId && found.map((item) => (
        <Button key={item.id} title={`Connect to ${item.name}`} disabled={busy} onPress={() => void connect(item)} />
      ))}
      {device && !pendingId && ownership?.state === 'available' &&
        <Button title="Pair" disabled={busy} onPress={() => void startPairing(device)} />}
      {device && ownership?.state === 'yours' && ownership.device_id &&
        <Button title="Unpair" color="#b00020" disabled={busy} onPress={() => startUnpairing(device, ownership.device_id!)} />}
      {device && ownership?.state === 'unavailable' && <Text>This device is paired with someone else.</Text>}
      {device && <Button title="Disconnect" disabled={busy} onPress={() => void run('Disconnecting…', async (client) => {
        await client.devices.disconnect(device);
        return 'Disconnected.';
      })} />}
    </ScrollView>
  );
}
