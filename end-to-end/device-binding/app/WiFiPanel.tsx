import { useState } from 'react';
import { Alert, Button, Text, TextInput, View } from 'react-native';
import type { WiFiScanNetwork } from '@bota.dev/react-native-app-sdk';
import type { Profiles, wifiFor } from './wifi';

type WiFi = ReturnType<typeof wifiFor>;
type Props = {
  country: string;
  busy: boolean;
  run: (progress: string, action: (wifi: WiFi) => Promise<string>) => void;
};

export function WiFiPanel({ country, busy, run }: Props) {
  const [networks, setNetworks] = useState<WiFiScanNetwork[]>([]);
  const [profiles, setProfiles] = useState<Profiles>();
  const [ssid, setSsid] = useState('');
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState('Not read yet');

  function select(name: string) {
    setSsid(name);
    setPassword('');
  }

  // An accepted write and an established network connection are separate observations.
  async function read(wifi: WiFi) {
    setStatus('Reading…');
    try {
      const result = await wifi.status();
      const value = result.status === 'connected' && result.ssid ? `connected to ${result.ssid}` : result.status;
      setStatus(value);
      return `Wi-Fi status: ${value}.`;
    } catch {
      setStatus('Unknown');
      return 'Status unknown. Read Wi-Fi status again before retrying.';
    }
  }

  function change(progress: string, action: (wifi: WiFi) => Promise<void>) {
    run(progress, async wifi => {
      setStatus('Unknown');
      setNetworks([]);
      setProfiles(undefined);
      setPassword('');
      await action(wifi);
      return `Device accepted the request. ${await read(wifi)}`;
    });
  }

  function confirm(title: string, detail: string, label: string, action: (wifi: WiFi) => Promise<void>) {
    Alert.alert(title, detail, [
      { text: 'Cancel', style: 'cancel' },
      { text: label, style: 'destructive', onPress: () => change('Updating Wi-Fi…', action) },
    ]);
  }

  const input = { borderWidth: 1, borderColor: '#888', borderRadius: 6, padding: 12 };
  return (
    <View style={{ gap: 12 }}>
      <Text accessibilityRole="header" style={{ fontSize: 22, fontWeight: '600' }}>Device Wi-Fi</Text>
      <Text accessibilityLiveRegion="polite">Last project country result · {country}</Text>
      <Text>The project country is checked automatically before joining a network.</Text>
      <Text accessibilityLiveRegion="polite">Wi-Fi status · {status}</Text>
      <Button title="Read Wi-Fi status" disabled={busy} onPress={() => run('Reading Wi-Fi status…', read)} />
      <Button title="Scan Wi-Fi" disabled={busy} onPress={() => run('Syncing country and scanning…', async wifi => {
        setNetworks([]);
        const found = await wifi.scan();
        setNetworks(found);
        return found.length ? 'Select a network or enter its name.' : 'No networks found. Enter a name or scan again.';
      })} />
      {networks.map((network, index) => (
        <View key={index}>
          <Button title={`${network.ssid || 'Hidden network'} · ${network.quality}%${network.isOpen ? ' · Open' : ''}`}
            disabled={busy} onPress={() => select(network.ssid)} />
          {network.isSaved && !!network.ssid && <Button title={`Reconnect to ${network.ssid}`} disabled={busy}
            onPress={() => change('Connecting with the saved profile…',
              wifi => wifi.connect({ ssid: network.ssid, useSaved: true }))} />}
        </View>
      ))}
      <Text>Network name</Text>
      <TextInput accessibilityLabel="Network name" value={ssid} onChangeText={select} editable={!busy}
        autoCorrect={false} autoCapitalize="none" style={input} />
      <Text>Password · leave blank for an open network</Text>
      <TextInput accessibilityLabel="Wi-Fi password" value={password} onChangeText={setPassword} editable={!busy}
        secureTextEntry autoComplete="off" autoCorrect={false} autoCapitalize="none" style={input} />
      <Button title="Join Wi-Fi" disabled={busy || !ssid}
        onPress={() => change('Syncing country and joining Wi-Fi…', wifi => wifi.connect({ ssid, password }))} />
      <Button title="Saved networks" disabled={busy} onPress={() => run('Reading saved profiles…', async wifi => {
        setProfiles(undefined);
        const result = await wifi.saved();
        setProfiles(result);
        return result.networks.length ? 'Saved networks loaded.' : 'No saved networks.';
      })} />
      {profiles && profiles.networks.map(network => (
        <View key={network.ref}>
          <Text>{network.ssid} · {network.source}{network.isCurrent ? ' · Current' : ''}</Text>
          {network.source === 'personal' && <Button title="Connect with saved password" disabled={busy}
            onPress={() => change('Connecting with the saved profile…',
              wifi => wifi.connect({ ssid: network.ssid, useSaved: true }))} />}
          {profiles.canForget && network.source === 'personal' && network.canForget &&
            <Button title="Forget network" disabled={busy} color="#b00020" onPress={() =>
              confirm(`Forget ${network.ssid}?`, 'This removes the personal profile from the device.', 'Forget',
                wifi => wifi.forget(profiles, network))} />}
        </View>
      ))}
      <Button title="Disconnect Wi-Fi" disabled={busy} onPress={() => confirm('Disconnect device Wi-Fi?',
        'The current network will disconnect. Saved profiles and Bluetooth pairing are kept.', 'Disconnect Wi-Fi',
        wifi => wifi.disconnect())} />
    </View>
  );
}
