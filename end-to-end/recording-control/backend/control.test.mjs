import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { readConfig, RecordingControl } from './control.mjs';
import { controls, describeCommand, describeState, runCommand } from './public/recording.js';
import { createApp } from './server.mjs';

const TOKEN = 'a'.repeat(32);
const env = { BOTA_API_BASE_URL: 'https://api.bota.dev/v1', BOTA_API_KEY: 'sk_test_example', BOTA_END_USER_ID: 'eu_me', APP_ACCESS_TOKEN: TOKEN };
const KEY = '4e3b0d6a-91d5-4c1e-8a57-0c9f6f1f2a10';
const start = { type: 'start_recording', idempotency_key: KEY };

/** A small stand-in for the Bota API. It answers like the public documentation. */
function fakeBota() {
  const bota = { calls: [], commands: [], lose: 0, refuse: null,
    device: { id: 'dev_1', serial_number: 'SN-0001', name: null, status: 'bound', end_user_id: 'eu_me', battery_percent: 80,
      last_heartbeat_at: '2026-01-01T00:00:00Z', recording_state: { device_state: 'idle', wifi_ssid: 'private' } } };
  bota.fetch = async (address, { method, body, headers }) => {
    const url = new URL(address); const input = body && JSON.parse(body);
    bota.calls.push({ method, path: url.pathname.slice(3) + url.search, input });
    assert.equal(headers.Authorization, 'Bearer sk_test_example');
    const answer = (status, value) => new Response(JSON.stringify(value), { status });
    const [, , , id, commands, commandId] = url.pathname.split('/');
    if (!id) return answer(200, { data: [bota.device, { ...bota.device, id: 'dev_2', end_user_id: 'eu_other' }], has_more: false });
    if (id !== bota.device.id) return answer(404, { error: { code: 'not_found' } });
    if (commands !== 'commands') return answer(200, bota.device);
    if (method === 'GET') return commandId ? answer(200, bota.commands.find((command) => command.id === commandId)) : answer(200, { data: bota.commands });
    if (bota.refuse) return answer(bota.refuse, { error: { code: 'refused' } });
    let command = bota.commands.find((item) => item.key === input.idempotency_key);
    if (!command) {
      command = { id: `cmd_${bota.commands.length + 1}`, key: input.idempotency_key, device_id: id, type: input.type, status: 'pending', grant_token: 'secret' };
      bota.commands.unshift(command);
    }
    if (bota.lose) { bota.lose -= 1; throw new Error('connection lost'); }
    return answer(202, command);
  };
  return bota;
}

async function setup(t, options = {}) {
  const bota = fakeBota();
  const control = new RecordingControl(readConfig(env), { fetchImpl: bota.fetch, ...options });
  const server = createApp(control, TOKEN).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.close(); server.closeAllConnections(); control.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, body, token = TOKEN) => {
    const response = await fetch(base + path, { method, headers: { Authorization: `Bearer ${token}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, body: await response.json() };
  };
  return { bota, control, base, call, posts: () => bota.calls.filter((item) => item.method === 'POST') };
}

test('settings are checked before the server starts', () => {
  assert.equal(readConfig(env).endUserId, 'eu_me');
  for (const [name, value] of [['BOTA_API_BASE_URL', 'http://api.bota.dev/v1'], ['BOTA_API_KEY', 'dtok_x'], ['BOTA_END_USER_ID', ''], ['APP_ACCESS_TOKEN', 'short']]) {
    assert.throws(() => readConfig({ ...env, [name]: value }), { message: `Check ${name} in .env.` });
  }
});

test('the page is public, but every API route needs the token', async (t) => {
  const { base, call, bota } = await setup(t);
  for (const path of ['/', '/app.js', '/recording.js', '/style.css']) assert.equal((await fetch(base + path)).status, 200);
  assert.equal((await fetch(`${base}/control.mjs`)).status, 401);
  assert.equal((await call('GET', '/api/devices', null, 'b'.repeat(32))).status, 401);
  assert.equal(bota.calls.length, 0);
});

test('only my devices and the needed fields are returned', async (t) => {
  const { bota, call } = await setup(t);
  assert.deepEqual((await call('GET', '/api/devices')).body, { data: [{ id: 'dev_1', name: 'SN-0001' }], has_more: false });
  const state = (await call('GET', '/api/devices/dev_1/state')).body;
  assert.equal(state.recording_state.device_state, 'idle');
  assert.ok(!JSON.stringify(state).includes('private'));
  bota.device.end_user_id = 'eu_other';
  for (const [method, path, body] of [['GET', 'state'], ['GET', 'commands'], ['GET', 'commands/cmd_1'], ['POST', 'commands', start]]) {
    assert.equal((await call(method, `/api/devices/dev_1/${path}`, body)).status, 404, path);
  }
  assert.equal((await call('GET', '/api/devices/dev_9/state')).status, 404);
  assert.equal(bota.commands.length, 0);
});

test('a command is sent once and followed until the device confirms', async (t) => {
  const { bota, call, posts } = await setup(t);
  const sent = await call('POST', '/api/devices/dev_1/commands', start);
  assert.equal(sent.body.status, 'pending');
  assert.ok(!('grant_token' in sent.body));
  assert.deepEqual(posts()[0].input, { type: 'start_recording', idempotency_key: KEY, ttl_seconds: 60 });
  bota.commands[0].status = 'executed';
  assert.equal((await call('GET', '/api/devices/dev_1/commands/cmd_1')).body.status, 'executed');
  assert.equal((await call('POST', '/api/devices/dev_1/commands', start)).body.status, 'executed');
  assert.equal(posts().length, 1);
  assert.equal((await call('POST', '/api/devices/dev_1/commands', { ...start, type: 'stop_recording' })).body.error.code, 'key_reused');
});

test('the Apple Watch package can send a request and find it again', async (t) => {
  const { call, posts } = await setup(t);
  const id = KEY.toUpperCase();
  const body = { type: 'stop_recording', idempotency_key: id, ttl_seconds: 59, params: { metadata: { watch_request_id: id } } };
  assert.equal((await call('POST', '/api/devices/dev_1/commands', body)).status, 200);
  assert.ok(!('params' in posts()[0].input));
  const [found] = (await call('GET', '/api/devices/dev_1/commands?limit=100')).body.data;
  assert.equal(found.params.metadata.watch_request_id, id);
});

test('commands from outside this backend stay hidden', async (t) => {
  const { bota, call } = await setup(t);
  bota.commands.push({ id: 'cmd_old', device_id: 'dev_1', type: 'start_recording', status: 'executed' });
  await call('POST', '/api/devices/dev_1/commands', start);
  assert.deepEqual((await call('GET', '/api/devices/dev_1/commands')).body.data.map((command) => command.id), ['cmd_2']);
  assert.equal((await call('GET', '/api/devices/dev_1/commands/cmd_old')).status, 404);
});

test('a lost answer is repeated with the same key, even after a restart', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'recording-control-'));
  const database = join(folder, 'requests.sqlite');
  const bota = fakeBota(); bota.lose = 1;
  const first = new RecordingControl(readConfig(env), { database, fetchImpl: bota.fetch });
  await assert.rejects(first.send('dev_1', start), { code: 'outcome_unknown' });
  first.close();
  const second = new RecordingControl(readConfig(env), { database, fetchImpl: bota.fetch });
  t.after(async () => { second.close(); await rm(folder, { recursive: true }); });
  assert.equal((await second.send('dev_1', { ...start, ttl_seconds: 20 })).id, 'cmd_1');
  assert.equal(bota.commands.length, 1);
  assert.equal(bota.calls.filter((item) => item.method === 'POST')[1].input.ttl_seconds, 60);
});

test('a late repeat never becomes a new command', async (t) => {
  let now = 0;
  const { bota, call, posts } = await setup(t, { now: () => now });
  bota.lose = 1;
  assert.equal((await call('POST', '/api/devices/dev_1/commands', start)).body.error.code, 'outcome_unknown');
  now = 60_000;
  assert.equal((await call('POST', '/api/devices/dev_1/commands', start)).body.error.code, 'request_expired');
  assert.equal(posts().length, 1);
});

test('refusals and wrong input give a clear answer', async (t) => {
  const { bota, call } = await setup(t);
  for (const [status, code] of [[400, 'device_unavailable'], [409, 'not_now'], [403, 'bota_rejected']]) {
    bota.refuse = status;
    assert.equal((await call('POST', '/api/devices/dev_1/commands', { ...start, idempotency_key: crypto.randomUUID() })).body.error.code, code);
  }
  const calls = bota.calls.length;
  for (const wrong of [{ type: 'factory_reset' }, { idempotency_key: 'x' }, { ttl_seconds: 5 }, { ttl_seconds: 301 }]) {
    assert.equal((await call('POST', '/api/devices/dev_1/commands', { ...start, ...wrong })).status, 400);
  }
  assert.equal(bota.calls.length, calls);
});

test('the page offers only what fits the device state', () => {
  const at = (device_state) => ({ recording_state: { device_state } });
  assert.deepEqual(controls(at('idle'), false), { start: true, stop: false });
  assert.deepEqual(controls(at('paused'), false), { start: false, stop: true });
  assert.deepEqual(controls(at('syncing'), false), { start: true, stop: true });
  assert.deepEqual(controls(at('idle'), true), { start: false, stop: false });
  assert.deepEqual(controls(null, false), { start: false, stop: false });
  assert.equal(describeState({ ...at('recording'), last_heartbeat_at: '1970-01-01T00:00:00Z' }, 30_000).seen, 'Reported 30 s ago');
  assert.match(describeState({ ...at('idle'), last_heartbeat_at: '1970-01-01T00:00:00Z' }, 180_000).seen, /^Last report 3 min ago/);
  assert.match(describeCommand({ type: 'start_recording', status: 'delivered' }), /Waiting/);
});

test('the page repeats a lost request with one key and stops waiting in the end', async () => {
  const sent = []; const updates = [];
  const answers = [Object.assign(new Error('lost'), { retry: true }), { id: 'cmd_1', status: 'pending' }, { id: 'cmd_1', status: 'executed', type: 'stop_recording' }];
  const api = async (method, path, body) => {
    sent.push([method, path, body?.idempotency_key]);
    const answer = answers.shift(); if (answer instanceof Error) throw answer; return answer;
  };
  let now = 0;
  const options = { onUpdate: (text) => updates.push(text), wait: async (ms) => { now += ms; }, now: () => now, key: KEY };
  await runCommand(api, 'dev_1', 'stop_recording', options);
  assert.deepEqual(sent.map(([method, , key]) => [method, key]), [['POST', KEY], ['POST', KEY], ['GET', undefined]]);
  assert.equal(updates.at(-1), 'The device stopped recording.');
  await assert.rejects(runCommand(async () => ({ id: 'cmd_1', status: 'pending' }), 'dev_1', 'start_recording', options), /Check the device/);
  await assert.rejects(runCommand(async () => { throw new Error('refused'); }, 'dev_1', 'start_recording', options), /refused/);
});
