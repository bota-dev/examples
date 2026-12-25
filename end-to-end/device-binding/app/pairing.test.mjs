import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BackendError, createBackend } from './backend.ts';
import { ConfirmPendingError, connectVerified, finishPairing, pair, unpair } from './pairing.ts';

const device = { serialNumber: 'SN-2025-001234', deviceType: 'bota_pin_4g', firmwareVersion: '1.2.0' };
const noWait = async () => {};
const unknown = () => new BackendError('outcome_unknown', 'No answer.');

/** Records every device and backend call in order. `change` replaces single calls. */
function setup(change = {}) {
  const log = [];
  const fake = (prefix, calls) => Object.fromEntries(Object.entries(calls).map(([name, run]) => [name, async (...args) => {
    log.push(`${prefix}.${name}`);
    return (change[name] ?? run)(...args);
  }]));
  const devices = fake('device', {
    connect: () => device, disconnect: () => {}, readPublicKey: () => 'ab'.repeat(64), readAuthNonce: () => '0f'.repeat(16),
    isProvisioned: () => true, provisionEnvelope: () => {}, deprovision: () => ({ success: true }),
  });
  const backend = fake('backend', {
    start: () => ({ pairing_id: 'p1', credential_envelope: 'opaque', expires_at: '' }), confirm: () => {}, abort: () => {},
    pairingGrant: () => ({ grant_blob: 'grant-p1' }), deviceGrant: () => ({ grant_blob: 'grant-d1' }), unpair: () => {},
  });
  return { devices, backend, log };
}
/** Fails the first `times` calls with a lost answer. */
const lose = (times) => { let left = times; return () => { if (left-- > 0) throw unknown(); }; };

test('the serial number read from the device decides, not the scan name', async () => {
  const f = setup();
  assert.equal(await connectVerified(f.devices, { name: 'other' }, ' SN-2025-001234 '), device);
  await assert.rejects(connectVerified(f.devices, { name: 'SN-2025-009999' }, 'SN-2025-009999'), /different device/);
  assert.equal(f.log.at(-1), 'device.disconnect');
});

test('pairing confirms only after the device stored the unchanged credential', async () => {
  let sent;
  const f = setup({ start: (body) => { sent = body; return { pairing_id: 'p1', credential_envelope: 'opaque' }; },
    provisionEnvelope: (_device, envelope, environment) => assert.deepEqual([envelope, environment], ['opaque', 'production']) });
  await pair(f.devices, f.backend, device, noWait);
  assert.deepEqual(f.log, ['device.readPublicKey', 'device.isProvisioned', 'backend.start', 'device.provisionEnvelope', 'backend.confirm']);
  assert.deepEqual(sent, { serial_number: 'SN-2025-001234', model: 'bota_pin', pk_d: 'ab'.repeat(64), has_credential: true, firmware_version: '1.2.0' });
});

test('a device that did not store the credential cancels the pairing, even if the cancel fails', async () => {
  for (const abort of [() => {}, () => { throw unknown(); }]) {
    const f = setup({ provisionEnvelope: () => { throw new Error('link lost'); }, abort });
    await assert.rejects(pair(f.devices, f.backend, device, noWait), /link lost/);
    assert.equal(f.log.at(-1), 'backend.abort');
    assert.ok(!f.log.includes('backend.confirm'));
  }
});

test('an old credential on the device is cleared with a grant for this pairing', async () => {
  const f = setup({ provisionEnvelope: async (_device, _envelope, _environment, options) => {
    assert.equal(await options.fetchDeprovisionGrant('0f'.repeat(16)), 'grant-p1');
    await assert.rejects(options.fetchDeprovisionGrant(null), /nonce/);
  } });
  await pair(f.devices, f.backend, device, noWait);
  assert.equal(f.log.at(-1), 'backend.confirm');
});

test('a lost confirm is repeated, then left open to finish, and never cancelled', async () => {
  const short = setup({ confirm: lose(2) });
  await pair(short.devices, short.backend, device, noWait);
  const long = setup({ confirm: lose(3) });
  await assert.rejects(pair(long.devices, long.backend, device, noWait),
    (error) => error instanceof ConfirmPendingError && error.pairingId === 'p1');
  assert.ok(!long.log.includes('backend.abort'));
  await finishPairing(long.backend, 'p1', noWait);
});

test('a refused step is not repeated', async () => {
  const refuse = () => { throw new BackendError('pairing_ended', 'Start again.'); };
  const f = setup({ confirm: refuse });
  await assert.rejects(pair(f.devices, f.backend, device, noWait), { code: 'pairing_ended' });
  assert.equal(f.log.filter((call) => call === 'backend.confirm').length, 1);
  const other = setup({ start: () => { throw new BackendError('device_unavailable', 'Paired with someone else.'); } });
  await assert.rejects(pair(other.devices, other.backend, device, noWait), { code: 'device_unavailable' });
  assert.ok(!other.log.includes('device.provisionEnvelope'));
});

test('unknown models and devices without a key stop before the backend', async () => {
  const f = setup({ readPublicKey: () => null });
  await assert.rejects(pair(f.devices, f.backend, { ...device, deviceType: 'other' }, noWait), /model/);
  await assert.rejects(pair(f.devices, f.backend, device, noWait), /public key/);
  assert.deepEqual(f.log, ['device.readPublicKey']);
});

test('unpairing clears the device before the server', async () => {
  const f = setup({ unpair: lose(1) });
  await unpair(f.devices, f.backend, device, 'dev_1', noWait);
  assert.deepEqual(f.log, ['device.isProvisioned', 'device.readAuthNonce', 'backend.deviceGrant', 'device.deprovision', 'backend.unpair', 'backend.unpair']);
  const refused = setup({ deprovision: () => ({ success: false, error: 'device_busy' }) });
  await assert.rejects(unpair(refused.devices, refused.backend, device, 'dev_1', noWait), /device_busy/);
  assert.ok(!refused.log.includes('backend.unpair'));
  const cleared = setup({ isProvisioned: () => false });
  await unpair(cleared.devices, cleared.backend, device, 'dev_1', noWait);
  assert.deepEqual(cleared.log, ['device.isProvisioned', 'backend.unpair']);
});

test('the app sends its token only to https or this computer, and reads backend errors', async () => {
  for (const address of ['http://example.com', 'https://user:pw@example.com', 'https://example.com/path', 'ftp://localhost']) {
    assert.throws(() => createBackend(address, 'token'), /address/);
  }
  assert.throws(() => createBackend('https://example.com', ' '), /app token/);
  const answers = [Response.json({ state: 'yours', device_id: 'dev_1' }),
    Response.json({ error: { code: 'pairing_ended', message: 'Start again.' } }, { status: 409 }), new Response('not json')];
  const calls = [];
  const backend = createBackend('http://127.0.0.1:8788/', 'token', async (url, init) => { calls.push([url, init]); return answers.shift(); });
  assert.equal((await backend.lookup('SN-2025-001234')).state, 'yours');
  await assert.rejects(backend.confirm('p1'), { code: 'pairing_ended', message: 'Start again.' });
  await assert.rejects(backend.confirm('p1'), { code: 'outcome_unknown' });
  assert.equal(calls[0][0], 'http://127.0.0.1:8788/api/devices?serial_number=SN-2025-001234');
  assert.equal(calls[0][1].headers.Authorization, 'Bearer token');
});
