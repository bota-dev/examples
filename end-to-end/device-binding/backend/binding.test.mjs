import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { BindingService, readConfig } from './binding.mjs';
import { createApp } from './server.mjs';

const TOKEN = 'app-token-for-tests-0123456789abcdef';
const SERIAL = 'SN-2025-001234';
const PK = 'ab'.repeat(64);
const NONCE = '0f'.repeat(16);
const ENVELOPE = 'opaque-encrypted-credential';
const start = { serial_number: SERIAL, model: 'bota_pin', pk_d: PK, has_credential: false, firmware_version: '1.2.0' };

/** A small Bota API that follows the public bind, confirm, abort and unbind pages. */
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
      state.attempts.set(id, { active: true, confirmed: false, user: body.end_user_id });
      return [200, { ...d, binding_attempt_id: id, binding_expires_at: new Date(Date.now() + 600_000).toISOString(),
        credential_envelope: { format: 'bota-device-token-v1', encoding: 'base64url', data: ENVELOPE } }];
    }
    const attempt = state.attempts.get(attemptId);
    if (step === 'confirm') {
      if (!attempt?.active) return reject(400, 'invalid_request');
      if (!attempt.confirmed) Object.assign(d, { status: 'bound', end_user_id: attempt.user, binding_generation: d.binding_generation + 1 });
      attempt.confirmed = true;
      return [200, d];
    }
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
  return { ...bota.state, state: bota.state, database, call, restart: async () => { await shut(); await boot(); } };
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
  assert.deepEqual(bind.body, { end_user_id: 'eu_xyz789', pk_d: PK, credential_delivery: 'hpke_v1', confirmation_mode: 'device', firmware_version: '1.2.0' });
  assert.equal(bind.headers['idempotency-key'], undefined);
  const confirmed = await f.call('POST', `/api/pairings/${started.body.pairing_id}/confirm`);
  assert.deepEqual(confirmed.body, { state: 'paired', device_id: 'dev_abc123', binding_generation: 1 });
  assert.deepEqual((await f.call('GET', `/api/devices?serial_number=${SERIAL}`)).body, { state: 'yours', device_id: 'dev_abc123' });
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
  assert.equal((await f.call('POST', '/api/pairings', start)).body.error.code, 'already_yours');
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
