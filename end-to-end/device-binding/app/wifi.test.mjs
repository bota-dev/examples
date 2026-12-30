import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBackend } from './backend.ts';
import { wifiFor } from './wifi.ts';

const binding = { state: 'yours', device_id: 'dev_1', binding_generation: 7 };
const config = {
  protocol_version: 1, binding_generation: 7, country_alpha2: 'GB', country_revision: '9007199254740993',
  expected_firmware_version: '1.2.3',
  document: { format: 'bota-country-config-v1', encoding: 'base64url', data: 'A'.repeat(352) },
};
const applied = { result: 0, countryAlpha2: 'GB', countryRevision: config.country_revision, bindingGeneration: 7 };
const nonce = '09'.repeat(16);
const credentials = { ssid: ' Test network ', password: 'synthetic password' };

function setup({ deviceChanges, owner = binding, sdk, api, isCurrent } = {}) {
  const device = { id: 'radio', serialNumber: 'synthetic', firmwareVersion: '1.2.3',
    capabilities: { wifiUpload: true }, ...deviceChanges };
  let current = device;
  const calls = [];
  function record(methods) {
    return Object.fromEntries(Object.entries(methods).map(([name, fn]) => [name, (...args) => {
      calls.push([name, ...args]);
      return fn(...args);
    }]));
  }
  const devices = record({
    isProvisioned: async () => true,
    getStatus: async () => ({ state: 'idle', flags: { syncActive: false } }),
    applyCountryConfiguration: async () => applied,
    scanWiFiNetworks: async () => ({ networks: [] }),
    readWiFiProvisioningVersion: async () => 3,
    readAuthNonce: async () => nonce,
    configureSecureWiFi: async () => ({ success: true }),
    connectSavedWiFi: async () => ({ success: true }),
    getWiFiStatus: async () => ({ status: 'connecting' }),
    readSavedWiFiCapabilities: async () => ({ list: true, forget: true }),
    listSavedWiFi: async () => ({ success: true, list: { snapshotId: '1', networks: [] } }),
    forgetWiFi: async () => ({ success: true }),
    ...sdk,
  });
  devices.getConnectedDevices = () => [current];
  const backend = record({
    syncCountry: async (_, body) => ({ country_sync_result: 'accepted', country_config: body.force ? config : undefined }),
    wifiGrant: async (_, body) => ({ format: 'bota-wifi-config-v' + body.protocol_version, binding_generation: 7,
      action: body.action, auth_nonce: nonce, serial_number: device.serialNumber, expires_at: new Date(Date.now() + 30000).toISOString(),
      key_base64: 'synthetic-key', request_id: '42', envelope_base64: 'synthetic-envelope' }),
    ...api,
  });
  const observed = [];
  return { calls, device, names: () => calls.map(([name]) => name), observed,
    replace: () => { current = { ...device }; },
    wifi: wifiFor(devices, backend, device, owner, (value) => observed.push(value), isCurrent) };
}

test('first confirm delivers the signed document unchanged and reports the observed revision', async () => {
  const f = setup();
  await f.wifi.onBound({ ...binding, state: 'paired', country_config: config });
  assert.deepEqual(f.names(), ['isProvisioned', 'getStatus', 'applyCountryConfiguration', 'syncCountry']);
  assert.deepEqual(f.calls[2], ['applyCountryConfiguration', f.device, {
    protocolVersion: 1, bindingGeneration: 7, countryAlpha2: 'GB', countryRevision: config.country_revision,
    expectedFirmwareVersion: '1.2.3', document: config.document,
  }]);
  assert.deepEqual(f.calls[3][2].state, { status: 'applied', country_alpha2: 'GB', country_revision: config.country_revision });
  assert.deepEqual(f.observed, [applied]);
});

test('reconnect or lost confirm forces a heartbeat before scan, then checks again before joining', async () => {
  for (const version of [2, 3]) {
    const f = setup({ sdk: { readWiFiProvisioningVersion: async () => version } });
    await f.wifi.scan();
    assert.deepEqual(f.calls[2], ['syncCountry', 'dev_1', { binding_generation: 7, firmware_version: '1.2.3', force: true }]);
    assert.equal(f.names().at(-1), 'scanWiFiNetworks');
    await f.wifi.connect(credentials);
    assert.deepEqual(f.names().slice(-9), ['isProvisioned', 'getStatus', 'syncCountry', 'applyCountryConfiguration',
      'syncCountry', 'readWiFiProvisioningVersion', 'readAuthNonce', 'wifiGrant', 'configureSecureWiFi']);
    assert.deepEqual(f.calls.at(-2), ['wifiGrant', 'dev_1',
      { action: 'set', protocol_version: version, binding_generation: 7, auth_nonce: nonce }]);
    const [, id, sent, grant] = f.calls.at(-1);
    assert.equal(id, 'radio');
    assert.deepEqual(sent, credentials);
    assert.equal(grant.format, 'bota-wifi-config-v' + version);
    assert.ok(grant.expiresAt instanceof Date);
    assert.equal(grant.grantBlob, 'synthetic-envelope');
    assert.equal((await f.wifi.status()).status, 'connecting');
  }
});

test('no permission, no setup, a busy radio or bad country stops scan and configuration', async () => {
  for (const opts of [
    { owner: { state: 'available' } }, { owner: { ...binding, binding_generation: 0 } },
    { deviceChanges: { capabilities: {} } }, { deviceChanges: { firmwareVersion: '' } },
    { sdk: { isProvisioned: async () => false } },
    { sdk: { getStatus: async () => ({ flags: { syncActive: true } }) } },
    { api: { syncCountry: async () => ({ country_sync_result: 'accepted' }) } },
    { api: { syncCountry: async () => ({ country_sync_result: 'stale_binding', country_config: config }) } },
    ...[{ binding_generation: 8 }, { expected_firmware_version: '1.3' }, { country_revision: 7 }, { document: {} }]
      .map(change => ({ api: { syncCountry: async () => ({ country_sync_result: 'accepted', country_config: { ...config, ...change } }) } })),
    { sdk: { applyCountryConfiguration: async () => ({ ...applied, countryAlpha2: 'FR' }) } },
    { sdk: { applyCountryConfiguration: async () => ({ ...applied, result: 1 }) } },
  ]) {
    const f = setup(opts);
    await assert.rejects(f.wifi.scan());
    await assert.rejects(f.wifi.connect(credentials));
    assert.ok(!f.names().includes('scanWiFiNetworks') && !f.names().includes('wifiGrant'));
    assert.equal(f.observed.length, 0);
  }
});

test('only real firmware errors report failure, never a timeout or loss of the original connection', async () => {
  for (const status of [14, undefined, 0, 65536]) {
    const f = setup({ sdk: { applyCountryConfiguration: async () => { throw { code: 'protocol_rejected', protocolStatus: status }; } } });
    await assert.rejects(f.wifi.onBound({ ...binding, state: 'paired', country_config: config }));
    const reports = f.calls.filter(([name]) => name === 'syncCountry');
    if (status === 14) assert.deepEqual(reports[0][2].state, { status: 'failed', attempted_revision: config.country_revision, result: 14 });
    else assert.equal(reports.length, 0);
  }
  const f = setup({ sdk: { applyCountryConfiguration: async () => { f.replace(); return applied; } } });
  await assert.rejects(f.wifi.onBound({ ...binding, state: 'paired', country_config: config }));
  assert.equal(f.names().at(-1), 'applyCountryConfiguration');
  assert.deepEqual(f.observed, []);
});

test('each grant must match this device, binding, nonce, action, version and time', async () => {
  for (const change of [{ action: 'disconnect' }, { serial_number: 'another' }, { binding_generation: 8 },
    { auth_nonce: '00'.repeat(16) }, { expires_at: 'invalid' }, { expires_at: new Date(0).toISOString() },
    { format: 'bota-wifi-config-v2' }, { key_base64: '' }]) {
    const f = setup({ api: { wifiGrant: async () => ({
      format: 'bota-wifi-config-v3', action: 'set', serial_number: 'synthetic', binding_generation: 7,
      auth_nonce: nonce, key_base64: 'key', request_id: '1', envelope_base64: 'grant',
      expires_at: new Date(Date.now() + 30000).toISOString(), ...change,
    }) } });
    await assert.rejects(f.wifi.connect(credentials));
    assert.equal(f.names().at(-1), 'wifiGrant');
  }
  const f = setup({ sdk: { readAuthNonce: async () => '00'.repeat(16) } });
  await assert.rejects(f.wifi.connect(credentials));
  assert.equal(f.names().at(-1), 'readAuthNonce');
});

test('saved, open and disconnect use distinct SDK calls and fresh grants', async () => {
  const f = setup();
  await f.wifi.connect({ ssid: 'known', useSaved: true });
  assert.equal(f.calls.at(-1)[0], 'connectSavedWiFi');
  await f.wifi.connect({ ssid: 'open', password: '' });
  assert.deepEqual(f.calls.at(-1)[2], { ssid: 'open', password: '' });
  await f.wifi.disconnect();
  assert.equal(f.calls.at(-1)[3].action, 'disconnect');
  assert.deepEqual(f.calls.at(-1)[2], { ssid: '', password: '' });
  assert.equal(f.names().filter(n => n === 'readAuthNonce').length, 3);
  assert.equal(f.names().filter(n => n === 'applyCountryConfiguration').length, 2);
});

test('saved profiles require capability, personal permission and the current snapshot', async () => {
  const blocked = setup({ sdk: { readSavedWiFiCapabilities: async () => ({ list: false }) } });
  await assert.rejects(blocked.wifi.saved());
  assert.ok(!blocked.names().includes('wifiGrant'));
  const network = { ref: 1, ssid: 'known', canForget: true, source: 'personal' };
  const f = setup({ sdk: { listSavedWiFi: async () => ({ success: true,
    list: { snapshotId: '1', networks: [network, { ...network, ref: 2, source: 'managed' }] } }) } });
  const list = await f.wifi.saved();
  await assert.rejects(f.wifi.forget(list, list.networks[1]));
  await f.wifi.forget(list, network);
  assert.deepEqual(f.calls.at(-1)[2], { snapshotId: '1', ref: 1, ssid: 'known' });
  assert.equal(f.calls.at(-1)[3].action, 'forget');
});

test('backend sends authenticated country and one-shot grant requests to the paired device only', async () => {
  const calls = [];
  const backend = createBackend('https://app.example', 'appToken', async (url, init) => {
    calls.push([url, init.method, init.headers.Authorization, JSON.parse(init.body)]);
    return Response.json({});
  });
  const fetchCountry = { binding_generation: 7, firmware_version: '1.2.3', force: true };
  const authorize = { protocol_version: 3, action: 'set', auth_nonce: nonce, binding_generation: 7 };
  await backend.syncCountry('dev_1', fetchCountry);
  await backend.wifiGrant('dev_1', authorize);
  assert.deepEqual(calls, [
    ['https://app.example/api/devices/dev_1/country-sync', 'POST', 'Bearer appToken', fetchCountry],
    ['https://app.example/api/devices/dev_1/wifi-config/grant', 'POST', 'Bearer appToken', authorize],
  ]);
});

test('losing the app session while Bluetooth is still cached invalidates the operation', async () => {
  let active = true;
  const f = setup({
    isCurrent: () => active,
    sdk: { readAuthNonce: async () => { active = false; return nonce; } },
  });
  await assert.rejects(f.wifi.connect(credentials), /Connection lost/);
  assert.equal(f.names().at(-1), 'readAuthNonce');
});

test('changed project revision blocks set and auth failures never reuse a grant', async () => {
  const newer = setup({ api: { syncCountry: async (_, body) => ({
    country_sync_result: 'accepted', country_config: body.force ? config : { ...config, country_revision: '9007199254740994' },
  }) } });
  await assert.rejects(newer.wifi.connect(credentials), /project or pairing changed/);
  assert.ok(!newer.names().includes('wifiGrant'));
  const failed = setup({ sdk: { configureSecureWiFi: async () => ({ success: false, error: 'auth_failed' }) } });
  await assert.rejects(failed.wifi.connect(credentials), /Check the password/);
  assert.equal(failed.names().filter(name => name === 'configureSecureWiFi').length, 1);
  assert.equal(failed.names().filter(name => name === 'wifiGrant').length, 1);
});

test('a session owns the whole flow and cannot fall back or replay a failed join', async () => {
  const device = { id: 'ble' };
  const devices = { getConnectedDevices: () => [device] };
  const events = [];
  const confirmation = { ...binding, state: 'paired', country_config: config };
  const backend = { post: async () => assert.fail('unexpected request') };
  const wifi = wifiFor(devices, backend, device, binding, () => {}, () => true, options => {
    assert.equal(options.deviceId, binding.device_id);
    assert.equal(options.bindingGeneration, 7);
    assert.equal(options.post, backend.post);
    return {
      onBound: async value => { assert.equal(value, confirmation); events.push('bound'); },
      onReconnect: async () => events.push('reconnect'),
      scan: async () => { events.push('scan'); return { networks: [] }; },
      connect: async () => { events.push('connect'); throw Error('rejected'); },
      connectSaved: async () => { events.push('saved'); return { success: true }; },
      disconnect: async () => { events.push('disconnect'); return { success: true }; },
      close: () => events.push('close'),
    };
  });
  await wifi.onBound(confirmation);
  await wifi.onReconnect();
  await wifi.scan();
  await assert.rejects(wifi.connect(credentials), /rejected/);
  await wifi.connect({ ssid: 'Saved', useSaved: true });
  await wifi.disconnect();
  wifi.close();
  await assert.rejects(wifi.scan(), /Connection lost/);
  assert.deepEqual(events, ['bound','reconnect','scan','connect','saved','disconnect','close']);
});

test('setup transport restricts routes, propagates cancellation and preserves explicit backend denials', async () => {
  const requests = [];
  const api = createBackend('https://app.example', 'token', async (url, init) => {
    requests.push([url, init.signal]);
    return { ok: false, json: async () => ({ error: { code: 'stale_binding', message: 'internal' } }) };
  });
  const lifetime = new AbortController();
  for (const path of ['https://other.example', '/api/devices/dev_1/unpair', '/api/devices/../country-sync']) {
    assert.deepEqual(await api.post(path, {}, lifetime.signal), { error: { code: 'forbidden' } });
  }
  assert.equal(requests.length, 0);
  const path = '/api/devices/dev_1/country-sync';
  assert.deepEqual(await api.post(path, {}, lifetime.signal), { error: { code: 'stale_binding' } });
  lifetime.abort();
  await api.post(path, {}, lifetime.signal);
  assert.equal(requests.at(-1)[1].aborted, true);
});
