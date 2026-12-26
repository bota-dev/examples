import { BotaDeviceClient } from '/sdk/index.js';

const $ = (id) => document.getElementById(id);
const messages = {
  picker_cancelled: 'No device was chosen.',
  unsupported_browser: 'Bluetooth is not available on this computer.',
  identity_mismatch: 'This device has another serial number.',
};
let client;
let busy = false;
let wasConnected = false;

function show(message) {
  const device = client?.devices.connectedDevice;
  wasConnected = Boolean(device);
  $('connect').disabled = $('serial').disabled = busy || !client || Boolean(device);
  $('read').disabled = $('disconnect').disabled = busy;
  $('connected').hidden = !device;
  if (!device) $('status').replaceChildren();
  if (message !== undefined) $('message').textContent = message;
}

async function run(message, action) {
  if (busy) return;
  busy = true;
  show(message);
  try {
    message = await action();
  } catch (error) {
    console.error(error);
    message = messages[error.code] ?? `This did not work (${error.code ?? 'unknown error'}).`;
  }
  busy = false;
  $('list').hidden = true;
  show(message);
}

$('search').onsubmit = (event) => {
  event.preventDefault();
  // The SDK opens the device list, connects, and rejects a device with another serial number.
  run('Searching…', async () => {
    const device = await client.devices.connect({ expectedSerialNumber: $('serial').value.trim() });
    return `Connected to ${device.serialNumber}.`;
  });
};

window.bluetoothList.onDevices((devices) => {
  $('list').hidden = false;
  $('devices').replaceChildren(...devices.map(({ deviceId, deviceName }) => {
    const button = document.createElement('button');
    button.textContent = deviceName || deviceId;
    button.onclick = () => {
      $('list').hidden = true;
      show('Connecting…');
      window.bluetoothList.choose(deviceId);
    };
    const item = document.createElement('li');
    item.append(button);
    return item;
  }));
});
$('cancel').onclick = () => window.bluetoothList.choose('');

$('read').onclick = () => run('Reading…', async () => {
  const { status, identity } = await client.devices.readSnapshot();
  const rows = {
    Battery: `${status.batteryPercent} %`,
    State: status.state,
    Storage: `${status.storageUsedMb} of ${status.storageTotalMb} MB used`,
    'Recordings waiting': status.pendingRecordings,
    Firmware: identity.firmwareRevision ?? 'Not reported',
  };
  $('status').replaceChildren(...Object.entries(rows).flatMap(([name, value]) => {
    const term = document.createElement('dt');
    const detail = document.createElement('dd');
    term.textContent = name;
    detail.textContent = value;
    return [term, detail];
  }));
  return '';
});
$('disconnect').onclick = () => run('Disconnecting…', async () => {
  await client.devices.disconnect();
  return 'Disconnected.';
});

try {
  client = await BotaDeviceClient.create();
  show(client.devices.isSupported ? '' : messages.unsupported_browser);
  // The SDK has no event for a lost connection, so look at its local state.
  setInterval(() => {
    if (wasConnected && !busy && !client.devices.connectedDevice) show('The connection was lost.');
  }, 500);
} catch (error) {
  console.error(error);
  show('The SDK did not start.');
}
