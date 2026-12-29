import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createBackend } from '../app/backend.ts';
import { connectVerified, pair as pairDevice } from '../app/pairing.ts';
import { wifiFor } from '../app/wifi.ts';
import { BindingService, readConfig } from './binding.mjs';
import { createApp } from './server.mjs';

const TOKEN = 'app-token-for-tests-0123456789abcdef';
const SERIAL = 'SN-2025-001234';
const PK = 'ab'.repeat(64);
const NONCE = '0f'.repeat(16);
const ENVELOPE = 'opaque-encrypted-credential';
const start = { serial_number: SERIAL, model: 'bota_pin', pk_d: PK, has_credential: false, firmware_version: '1.2.0' };
const country = {
  protocol_version: 1, binding_generation: 1, country_alpha2: 'GB', country_revision: '5',
  expected_firmware_version: '1.2.0',
  document: { format: 'bota-country-config-v1', encoding: 'base64url', data: Buffer.alloc(264, 1).toString('base64url') },
};
const countryPath = '/api/devices/dev_abc123/country-sync';
const grantPath = '/api/devices/dev_abc123/wifi-config/grant';
const sync = { binding_generation: 1, firmware_version: '1.2.0', force: true };
const wifi = { binding_generation: 1, protocol_version: 3, auth_nonce: NONCE, action: 'set' };

/** Simulates Bota's public binding, heartbeat and Wi-Fi grant endpoints. */
function fakeBota() {
  const state = { device: null, attempts: new Map(), calls: [], lose: null, elsewhere: false, count: 0 };
  const reject = (status, code) => [status, { error: { code, message: 'private upstream detail' } }];
  const run = (method, path, body) => {
    const d = state.device;
    if (method === 'GET' && path.startsWith('/v1/devices?')) return [200, { data: d ? [d] : [], has_more: false }];
    if (method === 'POST' && path === '/v1/devices') {
      if (d || state.elsewhere) return reject(409, 'resource_already_exists');
      state.device = { id: 'dev_abc123', serial_number: body.serial_number, model: body.model, status: 'unbound', end_user_id: null, binding_generation: 0 };
      return [201, state.device];
    }
    if (!d || !path.startsWith('/v1/devices/dev_abc123')) return reject(404, 'resource_not_found');
    const [, , , , action, attemptId, step] = path.split('/');
    if (method === 'GET' && !action) return [200, d];
    if (action === 'bind' && !attemptId) {
      if (d.status !== 'unbound') return reject(409, 'resource_already_exists');
      for (const attempt of state.attempts.values()) attempt.active = false;
      const id = `sk_attempt${++state.count}`;
      state.attempts.set(id, { active: true, confirmed: false, user: body.end_user_id, country: body.country_protocol_version === 1 });
      return [200, { ...d, binding_attempt_id: id, binding_expires_at: new Date(Date.now() + 600_000).toISOString(),
        credential_envelope: { format: 'bota-device-token-v1', encoding: 'base64url', data: ENVELOPE } }];
    }
    const attempt = state.attempts.get(attemptId);
    if (step === 'confirm') {
      if (!attempt?.active) return reject(400, 'invalid_request');
      if (attempt.confirmed) return [200, d];
      Object.assign(d, { status: 'bound', end_user_id: attempt.user, binding_generation: d.binding_generation + 1 });
      attempt.confirmed = true;
      return [200, attempt.country ? { ...d, country_config: state.country ?? country } : d];
    }
    if (action === 'heartbeat') return [200, {
      status: 'ok', pending_commands: [{ grant_token: 'other-material' }],
      country_sync_result: state.syncResult ?? 'accepted',
      ...(body.country_sync?.force ? { country_config: state.country ?? country } : {}),
    }];
    if (action === 'wifi-config' && attemptId === 'grant') return [201, {
      format: `bota-wifi-config-v${body.protocol_version}`, request_id: '42',
      envelope_base64: Buffer.alloc(body.protocol_version === 3 ? 541 : 509, 2).toString('base64'),
      key_base64: Buffer.alloc(32, 3).toString('base64'), expires_at: new Date(Date.now() + 60_000).toISOString(),
      auth_nonce: body.auth_nonce, action: body.action, binding_generation: d.binding_generation,
      serial_number: d.serial_number, extra: 'other-material', ...state.grantChanges,
    }];
    if (step === 'abort') { if (attempt && !attempt.confirmed) attempt.active = false; return [204, null]; }
    if (action === 'deprovision-grant') return [201, { grant_blob: `grant-for-${body.nonce_d}`, expires_at: new Date().toISOString() }];
    if (action === 'unbind') {
      if (d.status !== 'bound') return reject(400, 'invalid_request');
      Object.assign(d, { status: 'unbound', end_user_id: null });
      for (const item of state.attempts.values()) item.active = false;
      return [200, d];
    }
    return reject(404, 'resource_not_found');
  };
  const server = createServer(async (request, response) => {
    let text = '';
    for await (const chunk of request) text += chunk;
    const body = text ? JSON.parse(text) : undefined;
    state.calls.push({ method: request.method, path: request.url, body, headers: request.headers });
    const [status, value] = run(request.method, request.url, body);
    if (state.lose?.test(request.url)) { state.lose = null; request.socket.destroy(); return; } // The work happened; the answer is lost.
    response.writeHead(status, { 'Content-Type': 'application/json' });
    response.end(value === null ? undefined : JSON.stringify(value));
  });
  return { state, server };
}

async function setup(t) {
  const directory = mkdtempSync(join(tmpdir(), 'device-binding-'));
  const database = join(directory, 'pairings.sqlite');
  const bota = fakeBota();
  const listen = (server) => new Promise((done) => server.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${server.address().port}`)));
  const config = readConfig({ BOTA_API_BASE_URL: `${await listen(bota.server)}/v1`, BOTA_API_KEY: 'sk_test_example',
    BOTA_END_USER_ID: 'eu_xyz789', APP_ACCESS_TOKEN: TOKEN });
  let service; let app; let origin;
  const boot = async () => { service = new BindingService(config, { database }); app = createApp(service, TOKEN); origin = await listen(app); };
  const shut = async () => { await new Promise((done) => { app.close(done); app.closeAllConnections(); }); service.close(); };
  await boot();
  t.after(async () => { await shut(); bota.server.closeAllConnections(); bota.server.close(); rmSync(directory, { recursive: true, force: true }); });
  const call = async (method, path, body, token = TOKEN) => {
    const response = await fetch(origin + path, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}) });
    const text = await response.text();
    return { status: response.status, body: JSON.parse(text), text, headers: response.headers };
  };
  return { ...bota.state, state: bota.state, database, call, get origin() { return origin; }, restart: async () => { await shut(); await boot(); } };
}
const pair = async (f) => {
  const started = await f.call('POST', '/api/pairings', start);
  assert.equal(started.status, 200, started.text);
  return `/api/pairings/${started.body.pairing_id}`;
};

test('a new device is registered, prepared with encrypted delivery and confirmed', async (t) => {
  const f = await setup(t);
  const started = await f.call('POST', '/api/pairings', start);
  assert.deepEqual(Object.keys(started.body).sort(), ['credential_envelope', 'expires_at', 'pairing_id']);
  assert.equal(started.body.credential_envelope, ENVELOPE);
  assert.equal(started.headers.get('cache-control'), 'no-store');
  assert.equal(f.state.device.status, 'unbound');
  const bind = f.state.calls.find((call) => call.path.endsWith('/bind'));
  assert.deepEqual(bind.body, { end_user_id: 'eu_xyz789', pk_d: PK, credential_delivery: 'hpke_v1', confirmation_mode: 'device',
    firmware_version: '1.2.0', country_protocol_version: 1 });
  assert.equal(bind.headers['idempotency-key'], undefined);
  const confirmed = await f.call('POST', `/api/pairings/${started.body.pairing_id}/confirm`);
  assert.deepEqual(confirmed.body, { state: 'paired', device_id: 'dev_abc123', binding_generation: 1, country_config: country });
  assert.deepEqual((await f.call('GET', `/api/devices?serial_number=${SERIAL}`)).body,
    { state: 'yours', device_id: 'dev_abc123', binding_generation: 1 });
});

test('phone and local backend pair, apply country, then scan and join without sending credentials to either server', async (t) => {
  const f = await setup(t);
  const events = [];
  const requests = [];
  const backend = createBackend(f.origin, TOKEN, (url, init) => {
    requests.push([url, init.body]);
    const path = new URL(url).pathname;
    if (path === countryPath) {
      const request = JSON.parse(init.body);
      events.push(request.force ? 'force' : request.state.status);
    }
    if (path === grantPath) events.push('grant');
    return fetch(url, init);
  });
  const credentials = { ssid: 'Synthetic lab network', password: 'Synthetic test passphrase' };
  const device = { id: 'peripheral', serialNumber: SERIAL, deviceType: 'bota_pin',
    firmwareVersion: start.firmware_version, capabilities: { wifiUpload: true } };
  let provisioned = false;
  let rejectCountry = false;
  const devices = {
    connect: async () => device,
    getConnectedDevices: () => [device],
    readPublicKey: async () => PK,
    isProvisioned: async () => provisioned,
    provisionEnvelope: async (target, envelope) => {
      assert.equal(target, device);
      assert.equal(envelope, ENVELOPE);
      provisioned = true;
    },
    getStatus: async () => ({ state: 'idle', flags: { syncActive: false } }),
    applyCountryConfiguration: async (target, delivery) => {
      events.push('apply');
      assert.equal(target, device);
      assert.deepEqual(delivery.document, country.document);
      if (rejectCountry) throw Object.assign(new Error('device rejected country'), { code: 'protocol_rejected', protocolStatus: 255 });
      return { result: 0, bindingGeneration: delivery.bindingGeneration,
        countryAlpha2: delivery.countryAlpha2, countryRevision: delivery.countryRevision };
    },
    scanWiFiNetworks: async () => { events.push('scan'); return { networks: [{ ssid: credentials.ssid }] }; },
    readWiFiProvisioningVersion: async () => 3,
    readAuthNonce: async () => NONCE,
    configureSecureWiFi: async (id, network, grant) => {
      events.push('join');
      assert.equal(id, device.id);
      assert.deepEqual(network, credentials);
      assert.equal(grant.format, 'bota-wifi-config-v3');
      assert.equal(grant.authNonce, NONCE);
      assert.equal(grant.keyBase64, Buffer.alloc(32, 3).toString('base64'));
      assert.equal(grant.grantBlob, Buffer.alloc(541, 2).toString('base64'));
      return { success: true };
    },
  };
  const connected = await connectVerified(devices, { id: device.id }, SERIAL);
  const confirmed = await pairDevice(devices, backend, connected);
  const owner = await backend.lookup(SERIAL);
  assert.deepEqual(owner, { state: 'yours', device_id: confirmed.device_id, binding_generation: confirmed.binding_generation });
  // Optionally repeat this test against a packed SDK without changing the app dependency.
  const candidate = process.env.BOTA_SDK_CANDIDATE_PACKAGE_JSON;
  const factory = candidate ? createRequire(candidate)('@bota.dev/react-native-app-sdk/runtime').createWiFiSetupSession : undefined;
  if (candidate) assert.equal(typeof factory, 'function');
  const setupWiFi = wifiFor(devices, backend, connected, owner, () => {}, () => true, factory);
  await setupWiFi.onBound(confirmed);
  assert.deepEqual(events, ['apply', 'applied']);
  assert.deepEqual(f.state.calls.at(-1).body.country_sync.state,
    { status: 'applied', country_alpha2: country.country_alpha2, country_revision: country.country_revision });

  events.length = 0;
  assert.deepEqual(await setupWiFi.scan(), [{ ssid: credentials.ssid }]);
  await setupWiFi.connect(credentials);
  assert.deepEqual(events, ['force', 'apply', 'applied', 'scan', 'force', 'apply', 'applied', 'grant', 'join']);
  assert.deepEqual(f.state.calls.at(-1).body, { ...wifi, end_user_id: 'eu_xyz789' });
  for (const value of Object.values(credentials)) {
    assert.ok(!JSON.stringify(requests).includes(value));
    assert.ok(!JSON.stringify(f.state.calls).includes(value));
  }

  rejectCountry = true;
  events.length = 0;
  if (factory) {
    await setupWiFi.scan(); // The device can enforce offline radio eligibility.
    await assert.rejects(setupWiFi.connect(credentials), { code: 'protocol_rejected', protocolStatus: 255 });
    assert.deepEqual(events, ['force', 'apply', 'failed', 'scan', 'force', 'apply', 'failed']);
  } else {
    await assert.rejects(setupWiFi.scan(), /result 255/);
    await assert.rejects(setupWiFi.connect(credentials), /result 255/);
    assert.deepEqual(events, ['force', 'apply', 'failed', 'force', 'apply', 'failed']);
  }
  assert.deepEqual(f.state.calls.at(-1).body.country_sync.state,
    { status: 'failed', attempted_revision: country.country_revision, result: 255 });
  assert.equal(f.state.device.status, 'bound');
  assert.equal(f.state.calls.filter((call) => call.path.endsWith('/wifi-config/grant')).length, 1);
  setupWiFi.close();
  await assert.rejects(setupWiFi.scan(), /Connection lost/);
});

test('a missing firmware version still permits pairing without country delivery', async (t) => {
  const f = await setup(t);
  const started = await f.call('POST', '/api/pairings', { ...start, firmware_version: undefined });
  assert.equal(f.state.calls.at(-1).body.country_protocol_version, undefined);
  const confirmed = await f.call('POST', `/api/pairings/${started.body.pairing_id}/confirm`);
  assert.deepEqual(confirmed.body, { state: 'paired', device_id: 'dev_abc123', binding_generation: 1 });
});

test('a lost confirm response recovers the signed country by scoped BLE heartbeat only', async (t) => {
  const f = await setup(t);
  const path = await pair(f);
  f.state.lose = /confirm$/;
  await f.call('POST', `${path}/confirm`);
  assert.deepEqual((await f.call('POST', `${path}/confirm`)).body,
    { state: 'paired', device_id: 'dev_abc123', binding_generation: 1 });
  f.state.country = { ...country, extra: 'other-material', document: { ...country.document, extra: 'other-material' } };
  const response = await f.call('POST', countryPath, sync);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(response.body, { country_sync_result: 'accepted', country_config: country });
  assert.equal(f.state.calls.at(-1).path, '/v1/devices/dev_abc123/heartbeat');
  assert.deepEqual(f.state.calls.at(-1).body, { connection_type: ['ble'], firmware_version: '1.2.0',
    country_sync: { protocol_version: 1, binding_generation: 1, expected_end_user_id: 'eu_xyz789', force: true } });
  for (const state of [{ status: 'applied', country_alpha2: 'GB', country_revision: '5' },
    { status: 'failed', attempted_revision: '5', result: 255 }, { status: 'missing' }]) {
    const report = await f.call('POST', countryPath, { ...sync, force: false, state });
    assert.deepEqual(report.body, { country_sync_result: 'accepted' });
    assert.deepEqual(f.state.calls.at(-1).body.country_sync.state, state);
  }
  assert.equal(f.state.calls.filter((call) => call.path.endsWith('/bind')).length, 1);
});

test('a bad country package leaves pairing intact and a heartbeat alone never proves delivery', async (t) => {
  const f = await setup(t);
  f.state.country = { ...country, binding_generation: 2 };
  assert.deepEqual((await f.call('POST', `${await pair(f)}/confirm`)).body,
    { state: 'paired', device_id: 'dev_abc123', binding_generation: 1 });
  for (const change of [{ binding_generation: 2 }, { expected_firmware_version: 'other' }, { country_revision: '0' },
    { document: { ...country.document, data: 'opaque' } }, { document: undefined }]) {
    f.state.country = { ...country, ...change };
    assert.equal((await f.call('POST', countryPath, sync)).status, 502);
  }
  f.state.country = country;
  for (const result of ['invalid', 'unavailable', 'stale_binding']) {
    f.state.syncResult = result;
    const response = await f.call('POST', countryPath, sync);
    assert.ok(response.status >= 400);
    assert.equal(response.body.country_config, undefined);
  }
});

test('each Wi-Fi operation gets a fresh, scoped, uncached grant and passes no network details', async (t) => {
  const f = await setup(t);
  await f.call('POST', `${await pair(f)}/confirm`);
  let count = 0;
  for (const action of ['set', 'disconnect', 'list_saved', 'forget']) {
    const input = { ...wifi, action, protocol_version: action === 'set' ? 2 : 3,
      auth_nonce: (++count).toString(16).padStart(32, '0') };
    const response = await f.call('POST', grantPath, input);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.body.format, `bota-wifi-config-v${input.protocol_version}`);
    assert.equal(response.body.action, action);
    assert.equal(response.body.auth_nonce, input.auth_nonce);
    assert.equal(response.body.key_base64, Buffer.alloc(32, 3).toString('base64'));
    assert.doesNotMatch(response.text, /other-material|eu_xyz789|sk_test_/);
    assert.equal(f.state.calls.at(-1).path, '/v1/devices/dev_abc123/wifi-config/grant');
    assert.deepEqual(f.state.calls.at(-1).body, { ...input, end_user_id: 'eu_xyz789' });
  }
  const stored = readFileSync(f.database, 'latin1') + readFileSync(`${f.database}-wal`, 'latin1');
  assert.ok(!stored.includes(country.document.data) && !stored.includes(Buffer.alloc(32, 3).toString('base64')));
});

test('a mismatched, unusable or expired grant is never relayed or automatically retried', async (t) => {
  const f = await setup(t);
  await f.call('POST', `${await pair(f)}/confirm`);
  for (const change of [{ serial_number: 'different' }, { binding_generation: 2 }, { auth_nonce: 'a'.repeat(32) },
    { action: 'forget' }, { format: 'bota-wifi-config-v2' }, { envelope_base64: 'bad' }, { key_base64: '' },
    { expires_at: new Date(0).toISOString() }, { request_id: '18446744073709551616' }]) {
    f.state.grantChanges = change;
    const response = await f.call('POST', grantPath, wifi);
    assert.equal(response.status, 502);
    assert.doesNotMatch(response.text, /key_base64|envelope_base64|other-material/);
  }
  f.state.calls.length = 0;
  f.state.lose = /grant$/;
  const lost = await f.call('POST', grantPath, wifi);
  assert.equal(lost.status, 502);
  assert.equal(lost.body.error.code, 'wifi_grant_unavailable');
  assert.equal(f.state.calls.filter((call) => call.path.endsWith('/grant')).length, 1);
});

test('Wi-Fi and country requests reject invalid inputs and client-supplied authority', async (t) => {
  const f = await setup(t);
  for (const [path, input] of [[countryPath, sync], [grantPath, wifi]]) {
    assert.equal((await f.call('POST', path, input, 'wrong')).status, 401);
    for (const change of [{ binding_generation: 0 }, { binding_generation: '1' }, { end_user_id: 'eu_other' },
      { password: 'test' }, { ssid: 'test' }, { expected_end_user_id: 'eu_other' }]) {
      assert.equal((await f.call('POST', path, { ...input, ...change })).status, 400);
    }
  }
  for (const change of [{ force: 'true' }, { firmware_version: '' }, { state: { status: 'missing', extra: true } },
    { state: { status: 'applied', country_alpha2: 'GB', country_revision: 5 } },
    { state: { status: 'failed', attempted_revision: '5', result: 0 } }]) {
    assert.equal((await f.call('POST', countryPath, { ...sync, ...change })).status, 400);
  }
  for (const change of [{ protocol_version: 1 }, { auth_nonce: '0'.repeat(32) }, { action: 'other' }]) {
    assert.equal((await f.call('POST', grantPath, { ...wifi, ...change })).status, 400);
  }
  assert.equal(f.state.calls.length, 0);
});

test('country and Wi-Fi operations require a current binding even for a previously paired device', async (t) => {
  const f = await setup(t);
  await f.call('POST', `${await pair(f)}/confirm`);
  f.state.calls.length = 0;
  for (const [path, input] of [[countryPath, sync], [grantPath, wifi]]) {
    Object.assign(f.state.device, { status: 'bound', end_user_id: 'eu_xyz789' });
    assert.equal((await f.call('POST', path, { ...input, binding_generation: 2 })).status, 409);
    f.state.device.end_user_id = 'eu_other';
    assert.equal((await f.call('POST', path, input)).status, 404);
    Object.assign(f.state.device, { status: 'unbound', end_user_id: null });
    assert.equal((await f.call('POST', path, input)).status, 404);
  }
  assert.ok(f.state.calls.every((call) => call.method === 'GET'));
});

test('the attempt ID, API key and credential never reach the app, the database or an error', async (t) => {
  const f = await setup(t);
  const started = await f.call('POST', '/api/pairings', start);
  assert.doesNotMatch(started.text, /sk_/);
  const stored = readFileSync(f.database, 'latin1') + readFileSync(`${f.database}-wal`, 'latin1');
  assert.match(stored, /sk_attempt1/);
  assert.doesNotMatch(stored, new RegExp(`${ENVELOPE}|sk_test_example`));
  f.state.device.status = 'bound'; f.state.device.end_user_id = 'eu_other';
  assert.doesNotMatch((await f.call('POST', '/api/pairings', start)).text, /private upstream detail|eu_other|sk_/);
});

test('a lost confirm answer is repeated without a second binding', async (t) => {
  const f = await setup(t);
  const path = await pair(f);
  f.state.lose = /confirm$/;
  const lost = await f.call('POST', `${path}/confirm`);
  assert.equal(lost.body.error.code, 'outcome_unknown');
  assert.equal((await f.call('POST', `${path}/confirm`)).body.binding_generation, 1);
  assert.equal((await f.call('POST', `${path}/confirm`)).body.binding_generation, 1);
});

test('a restart between prepare and confirm keeps the pairing', async (t) => {
  const f = await setup(t);
  const path = await pair(f);
  await f.restart();
  assert.equal((await f.call('POST', `${path}/confirm`)).body.state, 'paired');
});

test('a lost register or bind answer is safe to start again', async (t) => {
  const f = await setup(t);
  f.state.lose = /\/devices$/;
  assert.equal((await f.call('POST', '/api/pairings', start)).body.error.code, 'outcome_unknown');
  f.state.lose = /\/bind$/;
  assert.equal((await f.call('POST', '/api/pairings', start)).body.error.code, 'outcome_unknown');
  assert.equal((await f.call('POST', `${await pair(f)}/confirm`)).body.binding_generation, 1);
  assert.equal(f.state.calls.filter((call) => call.method === 'POST' && call.path === '/v1/devices').length, 1);
});

test('an expired or replaced pairing cannot be confirmed', async (t) => {
  const f = await setup(t);
  const first = await pair(f);
  const second = await pair(f);
  assert.equal((await f.call('POST', `${first}/confirm`)).body.error.code, 'pairing_ended');
  assert.equal((await f.call('POST', `${first}/confirm`)).body.error.code, 'pairing_ended');
  assert.equal((await f.call('POST', `${second}/confirm`)).body.state, 'paired');
});

test('cancelling ends the attempt, and reports a pairing that had already finished', async (t) => {
  const f = await setup(t);
  const cancelled = await pair(f);
  assert.deepEqual((await f.call('POST', `${cancelled}/abort`)).body, { state: 'cancelled' });
  assert.equal((await f.call('POST', `${cancelled}/confirm`)).body.error.code, 'pairing_ended');
  const finished = await pair(f);
  f.state.lose = /confirm$/;
  await f.call('POST', `${finished}/confirm`);
  assert.deepEqual((await f.call('POST', `${finished}/abort`)).body, { state: 'paired' });
});

test("another user's or project's device is refused without a bind", async (t) => {
  const f = await setup(t);
  f.state.elsewhere = true;
  assert.equal((await f.call('POST', '/api/pairings', start)).body.error.code, 'device_unavailable');
  f.state.device = { id: 'dev_abc123', serial_number: SERIAL, status: 'bound', end_user_id: 'eu_other', binding_generation: 4 };
  assert.equal((await f.call('POST', '/api/pairings', start)).body.error.code, 'device_unavailable');
  assert.deepEqual((await f.call('GET', `/api/devices?serial_number=${SERIAL}`)).body, { state: 'unavailable', device_id: null });
  assert.equal((await f.call('POST', '/api/devices/dev_abc123/grant', { nonce_d: NONCE })).status, 404);
  assert.equal((await f.call('POST', '/api/devices/dev_abc123/unpair')).status, 404);
  assert.ok(!f.state.calls.some((call) => /bind$|grant$/.test(call.path)));
});

test('a credential from someone else is never cleared, however often the app tries', async (t) => {
  const f = await setup(t);
  const paired = { ...start, has_credential: true };
  const refused = async () => assert.equal((await f.call('POST', '/api/pairings', paired)).body.error.code, 'reset_required');
  await refused();
  await refused();
  assert.equal((await f.call('POST', `${await pair(f)}/grant`, { nonce_d: NONCE })).body.error.code, 'reset_required');
  assert.equal((await f.call('POST', '/api/pairings', paired)).status, 200); // Left by the unfinished pairing above.
  const other = new DatabaseSync(f.database);
  other.exec("INSERT INTO pairings VALUES ('other','eu_other','dev_abc123','sk_other','confirmed')");
  other.close();
  await refused();
  await refused();
  assert.ok(!f.state.calls.some((call) => call.path.endsWith('/deprovision-grant')));
});

test('a grant needs an open pairing or an owned device, and unpairing allows a new pairing', async (t) => {
  const f = await setup(t);
  await pair(f);
  const path = await pair(f);
  assert.deepEqual((await f.call('POST', `${path}/grant`, { nonce_d: NONCE })).body, { grant_blob: `grant-for-${NONCE}` });
  assert.equal((await f.call('POST', `${path}/grant`, { nonce_d: 'short' })).status, 400);
  await f.call('POST', `${path}/confirm`);
  assert.equal((await f.call('POST', `${path}/grant`, { nonce_d: NONCE })).body.error.code, 'pairing_ended');
  const duplicate = await f.call('POST', '/api/pairings', start);
  assert.equal(duplicate.body.error.code, 'already_yours');
  assert.doesNotMatch(duplicate.body.error.message, /unpair/i);
  assert.equal((await f.call('POST', '/api/devices/dev_abc123/grant', { nonce_d: NONCE })).status, 200);
  assert.deepEqual((await f.call('POST', '/api/devices/dev_abc123/unpair')).body, { state: 'unpaired' });
  assert.equal((await f.call('POST', `${await pair(f)}/confirm`)).body.binding_generation, 2);
});

test('a lost unpair answer is safe to repeat', async (t) => {
  const f = await setup(t);
  await f.call('POST', `${await pair(f)}/confirm`);
  f.state.lose = /unbind$/;
  assert.equal((await f.call('POST', '/api/devices/dev_abc123/unpair')).body.error.code, 'outcome_unknown');
  assert.deepEqual((await f.call('POST', '/api/devices/dev_abc123/unpair')).body, { state: 'unpaired' });
  assert.equal((await f.call('POST', '/api/devices/dev_abc123/grant', { nonce_d: NONCE })).body.error.code, 'already_unpaired');
  assert.equal(f.state.calls.filter((call) => call.path.endsWith('/unbind')).length, 1);
});

test('requests need the app token and valid device readings', async (t) => {
  const f = await setup(t);
  assert.equal((await f.call('POST', '/api/pairings', start, 'wrong')).status, 401);
  for (const change of [{ serial_number: 'a/b?c=d' }, { model: 'other' }, { pk_d: PK.toUpperCase() }, { firmware_version: 'x'.repeat(33) }, { has_credential: undefined }]) {
    assert.equal((await f.call('POST', '/api/pairings', { ...start, ...change })).status, 400);
  }
  assert.equal((await f.call('POST', '/api/unknown')).status, 404);
  assert.equal(f.state.calls.length, 0);
});

test('settings are checked before the server starts', () => {
  const good = { BOTA_API_BASE_URL: 'https://api.bota.dev/v1', BOTA_API_KEY: 'rk_example', BOTA_END_USER_ID: 'eu_1', APP_ACCESS_TOKEN: TOKEN };
  assert.equal(readConfig(good).apiBase, 'https://api.bota.dev/v1');
  for (const [name, value] of [['BOTA_API_BASE_URL', 'http://api.example.com/v1'], ['BOTA_API_KEY', ''], ['BOTA_END_USER_ID', 'user'],
    ['APP_ACCESS_TOKEN', 'short'], ['APP_ACCESS_TOKEN', `sk_test_${'x'.repeat(40)}`]]) {
    assert.throws(() => readConfig({ ...good, [name]: value }), { message: `Check ${name} in .env.` });
  }
});
