// Starts the real app and gives Chromium a simulated Bota device, so no Bluetooth is needed.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import electron from 'electron';

const ADDRESS = '09:09:09:09:09:09';
const uuid = (start) => `${start}-1000-8000-00805f9b34fb`;
const DEVICE = {
  [uuid('0000180a-0000')]: { [uuid('00002a25-0000')]: 'TEST0001', [uuid('00002a26-0000')]: '1.2.3' },
  [uuid('b07a0008-0000')]: { [uuid('b07a0008-0001')]: 'TEST0001' },
  // 50 % battery, 256 of 1024 MB used, idle, 2 recordings waiting
  [uuid('b07a0002-0000')]: { [uuid('b07a0002-0001')]: Buffer.from('3200000200000000290004000163', 'hex') },
};

async function connect(url, onEvent) {
  const socket = new WebSocket(url);
  await once(socket, 'open');
  const waiting = new Map();
  let last = 0;
  socket.onmessage = ({ data }) => {
    const { id, error, result, method, params } = JSON.parse(data);
    if (!id) return onEvent?.(method, params);
    const { resolve, reject } = waiting.get(id);
    waiting.delete(id);
    if (error) reject(new Error(error.message)); else resolve(result);
  };
  return (method, params = {}) => new Promise((resolve, reject) => {
    waiting.set(++last, { resolve, reject });
    socket.send(JSON.stringify({ id: last, method, params }));
  });
}

let app, profile, bluetooth, page;

async function simulateDevice(url) {
  const values = new Map();
  bluetooth = await connect(url, async (method, { address, type, characteristicId }) => {
    if (method === 'BluetoothEmulation.gattOperationReceived') {
      if (type === 'discovery' && !values.size) {
        for (const [serviceUuid, characteristics] of Object.entries(DEVICE)) {
          const { serviceId } = await bluetooth('BluetoothEmulation.addService', { address, serviceUuid });
          for (const [characteristicUuid, value] of Object.entries(characteristics)) {
            const added = await bluetooth('BluetoothEmulation.addCharacteristic',
              { serviceId, characteristicUuid, properties: { read: true } });
            values.set(added.characteristicId, Buffer.from(value).toString('base64'));
          }
        }
      }
      await bluetooth('BluetoothEmulation.simulateGATTOperationResponse', { address, type, code: 0 });
    } else if (method === 'BluetoothEmulation.characteristicOperationReceived') {
      await bluetooth('BluetoothEmulation.simulateCharacteristicOperationResponse',
        { characteristicId, type, code: 0, data: values.get(characteristicId) });
    }
  });
  await bluetooth('BluetoothEmulation.enable', { state: 'powered-on', leSupported: true });
  await bluetooth('BluetoothEmulation.simulatePreconnectedPeripheral',
    { address: ADDRESS, name: 'Bota Pin', manufacturerData: [], knownServiceUuids: [] });
}

async function run(expression) {
  const { result, exceptionDetails } = await page('Runtime.evaluate', { expression, userGesture: true, returnByValue: true });
  assert.equal(exceptionDetails, undefined);
  return result.value;
}
async function until(expression) {
  for (let tries = 0; tries < 100; tries++) {
    if (await run(expression)) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.fail(`Never true: ${expression}. The page shows: ${await run('document.body.innerText')}`);
}
const message = (text) => until(`document.getElementById('message').textContent === ${JSON.stringify(text)}`);
async function search(serial) {
  await run(`serial.value = '${serial}'; connect.click()`);
  await until(`document.querySelector('#devices button')`);
}

before(async () => {
  profile = await mkdtemp(join(tmpdir(), 'bota-electron-'));
  const flags = process.env.CI && process.platform === 'linux' ? ['--no-sandbox'] : [];
  app = spawn(electron, ['.', '--remote-debugging-port=0', `--user-data-dir=${profile}`, ...flags],
    { cwd: join(import.meta.dirname, '..') });
  let log = '';
  const url = await new Promise((resolve, reject) => {
    app.stderr.on('data', (data) => {
      log += data;
      const found = log.match(/DevTools listening on (ws:\S+)/);
      if (found) resolve(found[1]);
    });
    app.on('exit', () => reject(new Error(`Electron stopped: ${log}`)));
  });
  await simulateDevice(url);
  let target;
  for (let tries = 0; !target && tries < 100; tries++) {
    const list = await (await fetch(`http://${new URL(url).host}/json/list`)).json();
    target = list.find((item) => item.url.startsWith('app://bota/'));
    if (!target) await new Promise((resolve) => setTimeout(resolve, 100));
  }
  page = await connect(target.webSocketDebuggerUrl);
  await until(`document.getElementById('connect')?.disabled === false`);
}, { timeout: 60_000 });

after(async () => {
  if (app && app.exitCode === null) {
    app.removeAllListeners('exit');
    app.kill();
    await once(app, 'exit');
  }
  await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

test('connects, reads the status and disconnects', { timeout: 30_000 }, async () => {
  await search('TEST0001');
  await run(`document.querySelector('#devices button').click()`);
  await message('Connected to TEST0001.');
  await run('read.click()');
  await until(`document.getElementById('status').innerText.includes('50 %')`);
  const status = await run(`document.getElementById('status').innerText`);
  for (const text of ['idle', '256 of 1024 MB used', '1.2.3']) assert.ok(status.includes(text), status);
  await run('disconnect.click()');
  await message('Disconnected.');
});

test('rejects a device with another serial number', { timeout: 30_000 }, async () => {
  await search('OTHER1');
  await run(`document.querySelector('#devices button').click()`);
  await message('This device has another serial number.');
});

test('lets the user cancel the search', { timeout: 30_000 }, async () => {
  await search('TEST0001');
  await run('cancel.click()');
  await message('No device was chosen.');
});

test('notices a lost connection', { timeout: 30_000 }, async () => {
  await search('TEST0001');
  await run(`document.querySelector('#devices button').click()`);
  await message('Connected to TEST0001.');
  await bluetooth('BluetoothEmulation.simulateGATTDisconnection', { address: ADDRESS });
  await message('The connection was lost.');
});
