import { useEffect, useRef, useState } from 'react';
import { Alert, Button, ScrollView, Text, TextInput } from 'react-native';
import type { ConnectedDevice, DiscoveredDevice } from '@bota.dev/react-native-app-sdk';
import { BackendError, createBackend, type Ownership } from './backend';
import { WiFiError, wifiFor } from './wifi';
import { WiFiPanel } from './WiFiPanel';
import { createBota, requestBluetoothPermission } from './bota';
import { ConfirmPendingError, connectVerified, finishPairing, pair, unpair } from './pairing';

export default function App() {
  const bota = useRef<ReturnType<typeof createBota> | null>(null);
  const session = useRef<ReturnType<typeof wifiFor> | null>(null);
  function retireWiFi() {
    session.current?.close();
    session.current = null;
  }
  const inProgress = useRef(false);
  const connection = useRef<ConnectedDevice | null>(null);
  const [country, setCountry] = useState('Not checked on this connection');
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
    const clear = () => {
      retireWiFi();
      connection.current = null;
      setDevice(null);
      setOwnership(null);
      setCountry('Not checked on this connection');
      setMessage('Bluetooth disconnected. Reconnect and check status before retrying.');
    };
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
          if (active && state === 'disconnected' && connection.current?.id === _id) clear();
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
      retireWiFi();
      connection.current = null;
      void bota.current?.destroy().catch(() => {});
      bota.current = null;
    };
  }, []);

  async function run(progress: string, action: (client: ReturnType<typeof createBota>['client']) => Promise<string>) {
    if (inProgress.current || !bota.current || (device && device !== connection.current)) return;
    inProgress.current = true;
    const current = () => !!bota.current && (!device || connection.current === device);
    setBusy(true);
    setMessage(progress);
    try {
      const result = await action(bota.current.client);
      if (current()) setMessage(result);
    }
    catch (error) {
      if (error instanceof ConfirmPendingError) setPendingId(error.pairingId);
      if (current() || error instanceof ConfirmPendingError) setMessage(error instanceof Error ? error.message : 'Something went wrong.');
    } finally { inProgress.current = false; setBusy(false); }
  }

  const backend = () => createBackend(address, token);
  const refresh = async (connected: ConnectedDevice) => {
    const next = await backend().lookup(connected.serialNumber);
    if (connection.current !== connected) throw new Error('Connection changed. Connect again.');
    retireWiFi();
    setOwnership(next);
    return next;
  };

  function wifi(connected: ConnectedDevice, owner: Ownership) {
    if (!bota.current || connection.current !== connected) throw new WiFiError('Connect again.');
    return session.current ??= wifiFor(bota.current.client.devices, backend(), connected, owner, result => {
      if (connection.current === connected) setCountry(`${result.countryAlpha2} · revision ${result.countryRevision} applied`);
    }, () => connection.current === connected && bota.current?.client.isBluetoothReady === true, bota.current.setupSession);
  }

  function wifiMessage(error: unknown) {
    const { code, protocolStatus } = (error ?? {}) as { code?: string; protocolStatus?: number };
    if (code === 'protocol_rejected' && Number.isInteger(protocolStatus)) return `Device rejected the request (result ${protocolStatus}).`;
    if (code === 'stale_binding') return 'Pairing changed. Connect again to check ownership.';
    if (code === 'country_configuration_unavailable') return 'Project country unavailable. Check the project and try again.';
    return error instanceof WiFiError || error instanceof BackendError ? error.message :
      'Wi-Fi operation incomplete. Check the connection and device status before retrying.';
  }

  async function afterPair(connected: ConnectedDevice | null, confirmed: Awaited<ReturnType<typeof finishPairing>>) {
    setPendingId(null);
    if (!connected || connected !== connection.current) return 'Paired. Reconnect to set up Wi-Fi.';
    setOwnership(null); // Confirmation succeeded. A failed lookup must not offer another pairing.
    try {
      const owner = await refresh(connected);
      if (owner.state !== 'yours' || confirmed.device_id !== owner.device_id ||
        confirmed.binding_generation !== owner.binding_generation) return 'Pairing changed. Reconnect to check ownership.';
      if (!connected.capabilities?.wifiUpload) return 'Paired. This device does not advertise Wi-Fi.';
      setMessage('Paired. Applying the project country…');
      await wifi(connected, owner).onBound(confirmed);
      return 'Paired. Project country applied.';
    } catch (error) {
      return `Paired. ${wifiMessage(error)} Try Wi-Fi setup again without pairing again.`;
    }
  }

  const search = () => run('Searching for 10 seconds…', async (client) => {
    backend(); // Check the address and token before using Bluetooth.
    setFound([]);
    await client.devices.startScan({ timeout: 10_000 });
    return 'Choose your device.';
  });

  const connect = (item: DiscoveredDevice) => run('Connecting. Accept the Bluetooth request if your phone shows one.', async (client) => {
    client.devices.stopScan();
    const connected = await connectVerified(client.devices, item, serial);
    if (bota.current?.client !== client || !client.isBluetoothReady || !client.devices.getConnectedDevices().includes(connected)) throw new Error('Connection lost.');
    connection.current = connected;
    setDevice(connected);
    setFound([]);
    const owner = await refresh(connected);
    if (owner.state === 'yours' && connected.capabilities?.wifiUpload && !pendingId) {
      try { await wifi(connected, owner).onReconnect(); }
      catch (error) { return `Connected. ${wifiMessage(error)}`; }
    }
    return 'Connected. The serial number matches.';
  });

  const startPairing = (connected: ConnectedDevice) => run('Pairing. Keep the device close.', async (client) => {
    const confirmed = await pair(client.devices, backend(), connected);
    return afterPair(connected, confirmed);
  });

  const finish = (pairingId: string) => run('Finishing…', async () => {
    try { return await afterPair(device, await finishPairing(backend(), pairingId)); }
    catch (error) {
      if (!(error instanceof ConfirmPendingError)) setPendingId(null);
      throw error;
    }
  });

  const startUnpairing = (connected: ConnectedDevice, deviceId: string) => Alert.alert(
    'Unpair this device?', 'Recordings stay on the device. This is not a factory reset.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Unpair', style: 'destructive', onPress: () => void run('Unpairing. Keep the device close.', async (client) => {
        retireWiFi();
        await unpair(client.devices, backend(), connected, deviceId);
        setOwnership(null);
        setCountry('Not checked on this connection');
        await refresh(connected);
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
      {device && ownership?.state === 'yours' && !pendingId && (
        device.capabilities?.wifiUpload ? <WiFiPanel key={ownership.binding_generation} busy={busy} country={country}
          run={(progress, action) => void run(progress, async () => {
            try { return await action(wifi(device, ownership)); }
            catch (error) { return wifiMessage(error); }
          })} /> : <Text>This device does not advertise Wi-Fi.</Text>
      )}
      {device && ownership?.state === 'yours' && ownership.device_id &&
        <Button title="Unpair" color="#b00020" disabled={busy} onPress={() => startUnpairing(device, ownership.device_id!)} />}
      {device && ownership?.state === 'unavailable' && <Text>This device is paired with someone else.</Text>}
      {device && <Button title="Disconnect Bluetooth" disabled={busy} onPress={() => void run('Disconnecting…', async (client) => {
        await client.devices.disconnect(device);
        return 'Disconnected.';
      })} />}
    </ScrollView>
  );
}
