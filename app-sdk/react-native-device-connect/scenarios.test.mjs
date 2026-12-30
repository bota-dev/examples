import test from 'node:test';
import assert from 'node:assert/strict';
import { autoReconnect, deviceStatus } from './session.ts';
import { diagnosticCounts, heartbeat, installUpdate, logCounts, resetDevice, resumeReset, setWifiEnabled } from './operations.ts';
import { catalog, control, syncCapture, transferRuntime } from './recordings.ts';

const idle = { state: 'idle', flags: { syncActive: false }, batteryLevel: 72 };
const entry = {
  uuid: 'capture', generation: 3, ciphertextLength: '500', ciphertextSha256: 'a'.repeat(64),
  startedAtMs: '1000', startedAt: new Date(1000), durationMs: 900, plaintextLength: '424',
  storageFormat: 3, markersRequired: true,
};

function fixture() {
  const abort = new AbortController();
  const device = { id: 'radio', serialNumber: 'test-serial', firmwareVersion: '1' };
  const devices = {
    getConnectedDevices: () => [device], isProvisioned: async () => true, getStatus: async () => idle,
  };
  const recordings = { listPendingRecordings: async () => [entry], confirmRecording: assert.fail };
  const runtime = { client: { devices }, sdk: { recordings, factoryReset: {} } };
  const link = { runtime, device, signal: abort.signal, serialNumber: device.serialNumber,
    bindingGeneration: 7, deviceId: 'server' };
  return { abort, devices, runtime, link, recordings };
}

test('auto reconnect observes only the bound serial, stops on logout and drains on cleanup', async () => {
  const { abort, devices, link } = fixture();
  const events = [];
  let notify;
  Object.assign(devices, {
    onAutoReconnectStateChanged: callback => { notify = callback; return { remove() { notify = undefined; } }; },
    enableAutoReconnect: serial => events.push(serial), disableAutoReconnect: () => events.push('stop'),
    pauseAutoReconnect: async () => events.push('drained'),
  });
  const finish = autoReconnect(link, state => events.push(state));
  notify('other', 'connected');
  notify(link.serialNumber, 'searching');
  abort.abort();
  assert.equal(notify, undefined);
  await finish();
  assert.deepEqual(events, [link.serialNumber, 'searching', 'stop', 'drained']);
});

test('status rejects an unconfirmed pairing or same-ID replacement connection', async () => {
  const { devices, link } = fixture();
  assert.deepEqual(await deviceStatus(link), idle);
  devices.isProvisioned = async () => false;
  await assert.rejects(deviceStatus(link), /Pairing/);
  devices.isProvisioned = async () => true;
  devices.getStatus = async () => {
    devices.getConnectedDevices = () => [{ ...link.device }];
    return idle;
  };
  await assert.rejects(deviceStatus(link), /connection/);
});

test('stale identity, unknown generation and concurrent actions cannot use the radio', async () => {
  const { link } = fixture();
  await assert.rejects(deviceStatus({ ...link, serialNumber: 'other' }), /connection/);
  await assert.rejects(deviceStatus({ ...link, bindingGeneration: 0 }), /binding/);
  const pending = deviceStatus(link);
  await assert.rejects(deviceStatus(link), /current action/);
  await pending;
});

test('SDK presence requires two matching observations and omits modem details', async () => {
  const { runtime, link, devices } = fixture();
  const ids = ['1', '2', 'b'.repeat(32), 'b'.repeat(32)];
  runtime.client.clientPresence = { nextReport: async id => {
    assert.equal(id, 'radio');
    return { session_id: ids.shift() };
  } };
  devices.getStatus = async () => ({ ...idle, modemInfo: { imei: 'private' } });
  assert.equal(await heartbeat(link, assert.fail), false);
  assert.equal(await heartbeat(link, async (body, signal) => {
    assert.equal(signal, link.signal);
    assert.deepEqual(body, { deviceId: 'server', bindingGeneration: 7, firmwareVersion: '1',
      batteryLevel: 72, state: 'idle',
      clientContext: { binding_generation: 7, session_id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' } });
  }), true);
});

test('settings preserve unrelated preferences, verify readback and skip redundant writes', async () => {
  const { link, devices } = fixture();
  const original = { enabled_connections: { wifi: true, cellular: true }, upload_network_preference: ['wifi'],
    power_management: { wifi_idle_timeout_seconds: 90 } };
  let settings = original, writes = 0;
  devices.readConnectionSettings = async () => settings;
  devices.writeConnectionSettings = async (_, next) => { writes++; settings = next; };
  await setWifiEnabled(link, false);
  assert.deepEqual(await setWifiEnabled(link, false), { ...original, enabled_connections: { wifi: false, cellular: true } });
  assert.equal(writes, 1);
  devices.writeConnectionSettings = async () => {};
  await assert.rejects(setWifiEnabled(link, true), /not confirmed/);
});

test('retained diagnostic payloads and signatures stay on the device path', async () => {
  const { link, devices } = fixture();
  devices.readDiagnosticEvents = async () => ({ events: [
    { event_type: 'power', signature: 'private' }, { event_type: 'power' }, { event_type: 'radio' },
  ] });
  devices.acknowledgeDiagnosticEvents = assert.fail;
  assert.deepEqual([...await diagnosticCounts(link)], [['power', 2], ['radio', 1]]);
});

test('OTA asks for the approved release lazily and requires the installed version', async () => {
  const { runtime, link } = fixture();
  const release = { releaseId: 'release', version: '2', url: 'https://example.test/fw', checksum: 'b'.repeat(64), size: 1024 };
  runtime.client.ota = { performUpdateWithRecovery: async (device, image, issue, restart) => {
    assert.equal(device, link.device);
    assert.deepEqual(image, release);
    assert.equal(restart, undefined);
    assert.equal(await issue(), 'release');
  } };
  runtime.readInstalledFirmwareVersion = async () => '1';
  await assert.rejects(installUpdate(link, release, async id => id), /not confirmed/);
  runtime.readInstalledFirmwareVersion = async () => '2';
  assert.equal(await installUpdate(link, release, async id => id), '2');
  await assert.rejects(installUpdate(link, { ...release, url: 'http://example.test/fw' }, assert.fail), /release/);
  runtime.client.devices.getStatus = async () => ({ ...idle, flags: { syncActive: false, lowBattery: true } });
  await assert.rejects(installUpdate(link, release, assert.fail), /Charge/);
});

test('reset rejects a different owner or grant and propagates a persistence failure', async () => {
  const { runtime, link } = fixture();
  const owner = { deviceId: link.deviceId, serialNumber: link.serialNumber, commandId: 'intent', bindingGeneration: 7 };
  const sdk = runtime.sdk.factoryReset;
  await assert.rejects(resetDevice(link, { ...owner, bindingGeneration: 6 }, assert.fail, assert.fail), /intent/);
  sdk.factoryReset = async (_, options, grant) => grant({ ...options, serialNumber: 'other', nonce: 'test' });
  await assert.rejects(resetDevice(link, owner, assert.fail, assert.fail), /changed/);
  sdk.factoryReset = async (device, options, grant, save) => {
    assert.deepEqual(options, { commandId: 'intent', bindingGeneration: 7 });
    await grant({ ...options, serialNumber: device.serialNumber, nonce: 'test' });
    await save({ success: true, localRecordingsDeleted: 0 });
    return options;
  };
  await assert.rejects(resetDevice(link, owner, async () => 'grant', async record => {
    assert.deepEqual(record, { ...owner, localRecordingsDeleted: 0 });
    throw new Error('storage unavailable');
  }), /storage/);
});

test('reset recovery requires a saved result and matching SDK journal. Never send a second wipe', async () => {
  const { runtime, link, devices } = fixture();
  const saved = { deviceId: link.deviceId, serialNumber: link.serialNumber,
    commandId: 'intent', bindingGeneration: 7, localRecordingsDeleted: 0 };
  devices.isProvisioned = async () => false;
  runtime.sdk.factoryReset.factoryReset = assert.fail;
  await assert.rejects(resumeReset(link, { ...saved, localRecordingsDeleted: undefined }), /persisted/);
  await assert.rejects(resumeReset(link, { ...saved, deviceId: 'other' }), /owner/);
  runtime.sdk.factoryReset.resumePendingFactoryReset = async () => null;
  await assert.rejects(resumeReset(link, saved), /server/);
  runtime.sdk.factoryReset.resumePendingFactoryReset = async (_, generation, persist) => {
    assert.equal(generation, 7);
    assert.equal(persist, undefined);
    return { commandId: 'intent', bindingGeneration: generation };
  };
  assert.equal((await resumeReset(link, saved)).commandId, 'intent');
});

test('recording start, pause, resume and stop use separate grants and read back activity', async () => {
  const { link, devices } = fixture();
  const actions = [];
  let state = 'idle';
  devices.getRecordingActivity = async () => ({ state, pauseSupported: true, recordingUuid: state === 'idle' ? null : 'take' });
  for (const [name, next] of Object.entries({ Start: 'recording', Pause: 'paused', Resume: 'recording', Stop: 'idle' })) {
    devices['request' + name + 'Recording'] = async (_, grantOrId, fetchGrant) => {
      await (fetchGrant ?? grantOrId)('nonce');
      state = next;
      return { success: true };
    };
    const result = await control(link, { action: name.toLowerCase(), recordingUuid: 'take' },
      async request => { actions.push(request.action); return 'grant'; });
    assert.equal(result.state, next);
  }
  assert.deepEqual(actions, ['start', 'pause', 'resume', 'stop']);
});

test('stale recording selection and unsupported pause block a grant', async () => {
  const { link, devices } = fixture();
  devices.getRecordingActivity = async () => ({ state: 'recording', recordingUuid: 'current', pauseSupported: false });
  await assert.rejects(control(link, { action: 'stop', recordingUuid: 'other' }, assert.fail), /changed/);
  await assert.rejects(control(link, { action: 'pause', recordingUuid: 'current' }, assert.fail), /controls/);
});

const recovery = { reserve: async () => {}, allowCreate: false, onRecoveryState: async () => {} };
test('catalog is metadata only. Recheck generation, unique selection and idle state before sync', async () => {
  const { link, recordings, devices } = fixture();
  const [selected] = await catalog(link);
  for (const rows of [[], [entry, entry], [{ ...entry, generation: 4 }], [{ uuid: entry.uuid }]]) {
    recordings.listPendingRecordings = async () => rows;
    await assert.rejects(syncCapture(link, selected, 'ble', {}, recovery), /original/);
  }
  recordings.listPendingRecordings = async () => [entry];
  await assert.rejects(syncCapture(link, selected, 'ble', {}, {
    ...recovery, reserve: async () => { throw new Error('another owner'); },
  }), /another owner/);
  devices.getStatus = async () => ({ ...idle, flags: { syncActive: true } });
  await assert.rejects(syncCapture(link, selected, 'ble', {}, recovery), /idle/);
});

for (const route of ['ble', 'local_wifi']) {
  test(route + ' passes the original identity and recovery mode and awaits disposal', async () => {
    const { runtime, link } = fixture();
    const events = [];
    runtime.supportsLocalWifiHandoff = async (_, signal, markers) => {
      assert.equal(signal, link.signal);
      assert.equal(markers, true);
      events.push('capabilities');
      return true;
    };
    runtime.createEncryptedUploadV2Backend = config => ({
      async sync(device, row, target) {
        assert.equal(config.signal, link.signal);
        assert.equal(device, link.device);
        assert.equal(target.deviceId, 'server');
        assert.equal(target.bindingGeneration, 7);
        assert.equal(target.allowCreate, false);
        assert.equal(row.startedAtMs, '1000');
        assert.equal(row.durationMs, '900');
        assert.equal(row.ciphertextSha256, entry.ciphertextSha256);
        events.push(target.transport);
        return { recordingId: 'confirmed' };
      },
      async dispose() { events.push('disposed'); },
    });
    assert.equal((await syncCapture(link, entry, route, {}, recovery)).recordingId, 'confirmed');
    assert.deepEqual(events, [...(route === 'ble' ? [] : ['capabilities']), route, 'disposed']);
  });
}

test('unsupported Wi-Fi never falls back and lost confirmation never triggers deletion', async () => {
  const { runtime, link } = fixture();
  const events = [];
  runtime.supportsLocalWifiHandoff = async () => false;
  runtime.createEncryptedUploadV2Backend = () => ({
    async sync(_, row, target) {
      await target.onRecoveryState('awaiting_device_confirmation');
      throw new Error('lost confirmation');
    },
    async dispose() { events.push('drained'); },
  });
  const attempt = route => syncCapture(link, entry, route, {}, { ...recovery, onRecoveryState: async s => events.push(s) });
  await assert.rejects(attempt('local_wifi'), /unavailable/);
  assert.deepEqual(events, []);
  await assert.rejects(attempt('ble'), /lost confirmation/);
  assert.deepEqual(events, ['awaiting_device_confirmation', 'drained']);
});

test('failed transfer cleanup blocks replacing the owner', async () => {
  const { runtime, link } = fixture();
  runtime.createEncryptedUploadV2Backend = () => ({
    sync: async () => ({ recordingId: 'confirmed' }), dispose: async () => { throw new Error('drain error'); },
  });
  await assert.rejects(syncCapture(link, entry, 'ble', {}, recovery), /drain error/);
  await assert.rejects(deviceStatus(link), /cleanup failed/);
});

test('log observation stops counting on abort and drains before returning totals', async () => {
  const { runtime, link } = fixture();
  const until = new AbortController();
  let drained = false;
  runtime.sdk.logs = {
    subscribe: async (_, line) => {
      line({ message: 'private', isBacklog: true });
      line({ message: 'private', isBacklog: false });
      until.abort();
      line({ message: 'late', isBacklog: false });
      return { async remove() { await Promise.resolve(); drained = true; } };
    },
  };
  assert.deepEqual(await logCounts(link, until.signal), { live: 1, backlog: 1 });
  assert.equal(drained, true);
});

test('the installed SDK registers both transfer routes and OTA on a fully equipped host', async () => {
  const unavailable = names => Object.fromEntries(names.split(' ').map(key => [key, assert.fail]));
  const runtime = transferRuntime({
    apiVersion: 1, platform: 'android', checkScope() {}, signal: new AbortController().signal,
    randomBytes: length => new Uint8Array(length),
    persistence: { namespace: 'test', load: async () => null, save: assert.fail, remove: assert.fail },
    ble: unavailable('scan connect discoverServices disconnect read write subscribe'),
    files: unavailable('open metadata append truncate read finalize remove flush'),
    network: unavailable('download upload registerDownload unregister'),
    localWifi: unavailable('preflight join'),
  }, assert.fail, assert.fail);
  try {
    for (const operation of ['syncEncryptedRecordingV2', 'syncEncryptedRecordingV2LocalWifi',
      'updateFirmware', 'factoryReset', 'readDiagnosticEvents', 'startDeviceLogs']) {
      assert.equal(runtime.supports(operation), true, operation);
    }
  } finally {
    await runtime.sdk.destroy();
  }
});

test('only ordinary local transfers can report takeover. BLE may drop after ACTIVE', async () => {
  const { link, devices, runtime, recordings } = fixture();
  const ordinary = { ...entry, markersRequired: false };
  const states = [];
  runtime.supportsLocalWifiHandoff = async (_, __, markers) => {
    assert.equal(markers, false);
    return true;
  };
  const offline = { ...recovery, onHandoverState: s => states.push(s) };
  await assert.rejects(syncCapture(link, entry, 'local_wifi', {}, offline), /ordinary/);
  recordings.listPendingRecordings = async () => [ordinary];
  await assert.rejects(syncCapture(link, ordinary, 'ble', {}, offline), /ordinary/);
  runtime.createEncryptedUploadV2Backend = () => ({
    async sync(_, row, target) {
      assert.equal(row.markersRequired, false);
      target.onHandoverState('pending');
      target.onHandoverState('active');
      devices.getConnectedDevices = () => [];
      throw new Error('pending upload');
    },
    async dispose() { states.push('drained'); },
  });
  await assert.rejects(syncCapture(link, ordinary, 'local_wifi', {}, offline), /pending upload/);
  assert.deepEqual(states, ['pending', 'active', 'drained']);
});

test('recovery has no BLE dependency. Confirmation reuses the exact published capture without creating', async () => {
  const { resumeDeliveries, confirmDelivery } = await import('./recordings.ts');
  const { link, runtime, devices, recordings, abort } = fixture();
  const { device, ...binding } = link;
  devices.getConnectedDevices = assert.fail;
  const selected = { ...entry, markersRequired: false };
  const published = { captureKey: 'owned', uuid: entry.uuid, generation: 3, state: 'pending_confirmation' };
  const events = [];
  runtime.createEncryptedUploadV2Backend = () => ({
    async resumeLocalWifiDeliveries(target) {
      assert.equal(target.deviceId, binding.deviceId);
      assert.equal(target.bindingGeneration, 7);
      assert.equal(target.wake, true);
      assert.equal(await target.shouldResume('other'), false);
      assert.equal(await target.shouldResume('owned'), true);
      return [published];
    },
    async sync(_, capture, target) {
      assert.equal(target.allowCreate, false);
      assert.equal(target.transport, 'local_wifi');
      assert.equal(target.onHandoverState, undefined);
      events.push(capture.uuid);
      return { recordingId: 'confirmed' };
    },
    async dispose() { events.push('drained'); },
  });
  const [row] = await resumeDeliveries(binding, {}, true, async key => key === 'owned');
  assert.deepEqual(events, ['drained']);
  recordings.listPendingRecordings = async () => [selected];
  devices.getConnectedDevices = () => [device];
  runtime.supportsLocalWifiHandoff = async () => true;
  const confirm = result => confirmDelivery(link, selected, result, {}, { ...recovery, allowCreate: true });
  await assert.rejects(confirm({ ...row, generation: 4 }), /pending/);
  await assert.rejects(confirm({ ...row, state: 'await_publication' }), /pending/);
  assert.equal((await confirm(row)).recordingId, 'confirmed');
  assert.deepEqual(events, ['drained', 'capture', 'drained']);
  abort.abort();
  await assert.rejects(resumeDeliveries(binding, {}, false, assert.fail), /binding/);
});

test('offline setup requires range uploads and registers cloud-only recovery in the installed SDK', async () => {
  const stubs = names => Object.fromEntries(names.split(' ').map(key => [key, assert.fail]));
  const signal = new AbortController().signal;
  const host = {
    apiVersion: 1, platform: 'android', checkScope() {}, signal,
    randomBytes: length => new Uint8Array(length),
    persistence: { namespace: 'test', load: async () => null, save: assert.fail, remove: assert.fail },
    ble: stubs('scan connect discoverServices disconnect read write subscribe'),
    files: stubs('open metadata append truncate read finalize remove flush inspectPrefix'),
    network: stubs('download upload registerDownload unregister'),
    localWifi: stubs('preflight join'),
  };
  assert.throws(() => transferRuntime(host, assert.fail, assert.fail, 'allow_handover'), /file range/);
  const fetch = Object.assign(() => assert.fail(), { supportsFileRange: true });
  const runtime = transferRuntime(host, fetch, assert.fail, 'allow_handover');
  try {
    const { resumeDeliveries } = await import('./recordings.ts');
    const binding = { runtime, serialNumber: 'test', deviceId: 'server', bindingGeneration: 7, signal };
    const account = { baseUrl: 'https://example.invalid/dashboard/v1', scopeKey: 'test', accountId: 'a',
      environment: 'test', projectId: 'p', endUserId: 'u', getAccessToken: assert.fail };
    assert.deepEqual(await resumeDeliveries(binding, account, false, assert.fail), []);
  } finally {
    await runtime.sdk.destroy();
  }
});
