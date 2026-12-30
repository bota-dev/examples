import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const MODELS = ['bota_pin', 'bota_pin_pro', 'bota_note'];
const DEVICE_ID = /^dev_[A-Za-z0-9]+$/;

export class RequestError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const fail = (status, code, message) => { throw new RequestError(status, code, message); };
const requireInput = (condition, message) => { if (!condition) fail(400, 'invalid_request', message); };
const requireAnswer = (condition) => {
  if (!condition) fail(502, 'bota_response_invalid', 'Bota returned an unexpected answer.');
};
const onlyFields = (input, names) => input && typeof input === 'object' && !Array.isArray(input) &&
  Object.keys(input).every((name) => names.includes(name));
const generation = (value) => Number.isSafeInteger(value) && value > 0;
const firmware = (value) => typeof value === 'string' && /^[\x21-\x7e]{1,32}$/.test(value);
const decimalId = (value) => typeof value === 'string' && /^[1-9][0-9]{0,19}$/.test(value) && BigInt(value) <= 0xffffffffffffffffn;
const countryCode = (value) => typeof value === 'string' && /^[A-Z]{2}$/.test(value);

// Return only the signed document and the metadata the SDK needs to deliver it.
function countryConfig(value, bindingGeneration) {
  if (value?.protocol_version !== 1 || value.binding_generation !== bindingGeneration ||
      !countryCode(value.country_alpha2) || !decimalId(value.country_revision) || !firmware(value.expected_firmware_version) ||
      value.document?.format !== 'bota-country-config-v1' || value.document.encoding !== 'base64url' ||
      typeof value.document.data !== 'string' || !/^[A-Za-z0-9_-]{352}$/.test(value.document.data)) return undefined;
  const { protocol_version, binding_generation, country_alpha2, country_revision, expected_firmware_version } = value;
  const { format, encoding, data } = value.document;
  return { protocol_version, binding_generation, country_alpha2, country_revision, expected_firmware_version,
    document: { format, encoding, data } };
}

function validCountryState(state) {
  if (state?.status === 'missing') return onlyFields(state, ['status']);
  if (state?.status === 'applied') return onlyFields(state, ['status', 'country_alpha2', 'country_revision']) &&
    countryCode(state.country_alpha2) && decimalId(state.country_revision);
  return state?.status === 'failed' && onlyFields(state, ['status', 'attempted_revision', 'result']) &&
    decimalId(state.attempted_revision) && Number.isInteger(state.result) && state.result > 0 && state.result <= 65535;
}

function base64Bytes(value, length) {
  if (typeof value !== 'string' || value.length !== Math.ceil(length / 3) * 4) return false;
  const bytes = Buffer.from(value, 'base64');
  try { return bytes.length === length && bytes.some(Boolean) && bytes.toString('base64') === value; }
  finally { bytes.fill(0); }
}

export function readConfig(env) {
  const requireSetting = (condition, name) => { if (!condition) throw new Error(`Check ${name} in .env.`); };
  const api = URL.canParse(env.BOTA_API_BASE_URL ?? '') ? new URL(env.BOTA_API_BASE_URL) : null;
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(api?.hostname);
  requireSetting(api && (api.protocol === 'https:' || (api.protocol === 'http:' && local)) &&
    api.pathname.replace(/\/$/, '') === '/v1' && !api.search && !api.hash && !api.username, 'BOTA_API_BASE_URL');
  requireSetting(/^(sk_test_|sk_live_|rk_)[A-Za-z0-9_-]+$/.test(env.BOTA_API_KEY ?? ''), 'BOTA_API_KEY');
  requireSetting(/^eu_[A-Za-z0-9]+$/.test(env.BOTA_END_USER_ID ?? ''), 'BOTA_END_USER_ID');
  requireSetting(/^\S{32,256}$/.test(env.APP_ACCESS_TOKEN ?? '') &&
    !/^(sk_|rk_|dtok_|up_)/.test(env.APP_ACCESS_TOKEN), 'APP_ACCESS_TOKEN');
  return { apiBase: api.href.replace(/\/$/, ''), apiKey: env.BOTA_API_KEY,
    endUserId: env.BOTA_END_USER_ID, appToken: env.APP_ACCESS_TOKEN };
}

/**
 * Binds devices to one end user through the public Bota API.
 * The database keeps each attempt ID, so a restart does not lose a pairing.
 * It never stores the encrypted credential.
 */
export class BindingService {
  constructor(config, { database = ':memory:', fetchImpl = fetch } = {}) {
    this.config = config;
    this.fetch = fetchImpl;
    this.busy = new Set();
    this.db = new DatabaseSync(database);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS pairings (
        id TEXT PRIMARY KEY, end_user_id TEXT NOT NULL, device_id TEXT NOT NULL, attempt_id TEXT NOT NULL,
        state TEXT NOT NULL CHECK(state IN ('prepared','confirmed','aborted')))`);
  }

  close() { this.db.close(); }

  /** Calls Bota. An `outcome_unknown` error means the request may have worked. */
  async bota(method, path, body) {
    let response; let text;
    try {
      response = await this.fetch(this.config.apiBase + path, {
        method, redirect: 'error', signal: AbortSignal.timeout(20_000),
        headers: { Authorization: `Bearer ${this.config.apiKey}`, Accept: 'application/json',
          ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      text = await response.text();
    } catch {
      fail(502, 'outcome_unknown', 'Bota did not answer. Try the same step again.');
    }
    if (response.status >= 500) fail(502, 'outcome_unknown', 'Bota could not finish the request. Try the same step again.');
    let value = null;
    try { if (text) value = JSON.parse(text); } catch { requireAnswer(false); }
    if (!response.ok) {
      const error = new RequestError(response.status === 429 ? 429 : 502, 'bota_rejected',
        'Bota refused the request. Check the key, its scopes and the project settings.');
      error.botaStatus = response.status;
      throw error;
    }
    return value;
  }

  /** Runs one operation per device at a time in this process. */
  async exclusive(key, work) {
    if (this.busy.has(key)) fail(409, 'in_progress', 'Another request for this device is still running.');
    this.busy.add(key);
    try { return await work(); } finally { this.busy.delete(key); }
  }

  async findBySerial(serial) {
    const page = await this.bota('GET', `/devices?serial_number=${encodeURIComponent(serial)}`);
    requireAnswer(Array.isArray(page?.data) && page.data.length <= 1);
    const device = page.data[0];
    if (!device) return null;
    requireAnswer(DEVICE_ID.test(device.id) && device.serial_number === serial);
    return device;
  }

  async getDevice(id) {
    const device = await this.bota('GET', `/devices/${id}`);
    requireAnswer(device?.id === id);
    return device;
  }

  isMine(device) { return device.status === 'bound' && device.end_user_id === this.config.endUserId; }

  /** Tells the app what it may do, without revealing another user's binding. */
  async lookup(serial) {
    this.checkSerial(serial);
    const device = await this.findBySerial(serial);
    if (!device || device.status === 'unbound') return { state: 'available', device_id: null };
    if (!this.isMine(device)) return { state: 'unavailable', device_id: null };
    requireAnswer(generation(device.binding_generation));
    return { state: 'yours', device_id: device.id, binding_generation: device.binding_generation };
  }

  checkSerial(serial) {
    requireInput(typeof serial === 'string' && /^[A-Za-z0-9-]{4,64}$/.test(serial), 'Send the serial number read from the device.');
  }

  /** Step 1: register the device if needed, then prepare a binding that expires. */
  async start(input) {
    this.checkSerial(input?.serial_number);
    requireInput(MODELS.includes(input.model), 'Send the model read from the device.');
    requireInput(/^[0-9a-f]{128}$/.test(input.pk_d ?? ''), 'Send the public key read from the device.');
    requireInput(typeof input.has_credential === 'boolean', 'Send whether the device already holds a credential.');
    requireInput(input.firmware_version === undefined || firmware(input.firmware_version), 'Check the firmware version.');
    return this.exclusive(input.serial_number, async () => {
      const device = await this.findBySerial(input.serial_number) ?? await this.register(input);
      if (this.isMine(device)) fail(409, 'already_yours', 'This device is already paired with you. Reconnect to check its status and set up Wi-Fi.');
      if (device.status !== 'unbound') fail(409, 'device_unavailable', 'This device is paired with someone else.');
      // Check before saving anything, so a refused attempt never counts as an earlier pairing.
      if (input.has_credential) this.requirePreviousPairing(device.id);
      let bound;
      try {
        // A new attempt replaces an unfinished one, so this step is safe to repeat.
        bound = await this.bota('POST', `/devices/${device.id}/bind`, {
          end_user_id: this.config.endUserId, pk_d: input.pk_d,
          credential_delivery: 'hpke_v1', confirmation_mode: 'device',
          // Country delivery needs a known device firmware version. The preview cannot be applied.
          ...(input.firmware_version ? { firmware_version: input.firmware_version, country_protocol_version: 1 } : {}),
        });
      } catch (error) {
        if (error.botaStatus === 409) fail(409, 'device_unavailable', 'This device cannot be paired now.');
        throw error;
      }
      const envelope = bound?.credential_envelope;
      requireAnswer(bound?.id === device.id && bound.status === 'unbound' && /^sk_[A-Za-z0-9]+$/.test(bound.binding_attempt_id ?? '') &&
        Number.isFinite(Date.parse(bound.binding_expires_at)) && envelope?.format === 'bota-device-token-v1' &&
        envelope.encoding === 'base64url' && /^[A-Za-z0-9_-]{1,2048}$/.test(envelope.data ?? ''));
      const id = randomUUID();
      this.db.prepare("INSERT INTO pairings VALUES (?,?,?,?,'prepared')")
        .run(id, this.config.endUserId, device.id, bound.binding_attempt_id);
      return { pairing_id: id, credential_envelope: envelope.data, expires_at: bound.binding_expires_at };
    });
  }

  async register(input) {
    try {
      const device = await this.bota('POST', '/devices', { serial_number: input.serial_number, model: input.model,
        ...(input.firmware_version ? { firmware_version: input.firmware_version } : {}) });
      requireAnswer(DEVICE_ID.test(device?.id ?? '') && device.serial_number === input.serial_number);
      return device;
    } catch (error) {
      if (error.botaStatus !== 409) throw error;
      // Another request may have registered it. Otherwise it belongs to another project.
      return await this.findBySerial(input.serial_number) ??
        fail(409, 'device_unavailable', 'This device is registered elsewhere.');
    }
  }

  pairing(id) {
    const row = this.db.prepare('SELECT * FROM pairings WHERE id=? AND end_user_id=?').get(id, this.config.endUserId);
    return row ?? fail(404, 'not_found', 'Unknown pairing.');
  }

  setState(id, state) { this.db.prepare('UPDATE pairings SET state=? WHERE id=?').run(state, id); }

  /** Step 2: call this only after the device reports that it stored the credential. Safe to repeat. */
  async confirm(id) {
    const row = this.pairing(id);
    return this.exclusive(row.device_id, async () => {
      if (this.pairing(id).state === 'aborted') fail(409, 'pairing_ended', 'This pairing was cancelled. Start again.');
      let device;
      try {
        device = await this.bota('POST', `/devices/${row.device_id}/bind/${row.attempt_id}/confirm`, {});
      } catch (error) {
        if (error.botaStatus !== 400) throw error;
        this.setState(id, 'aborted');
        fail(409, 'pairing_ended', 'This pairing expired. Start again.');
      }
      requireAnswer(device?.id === row.device_id && this.isMine(device) && generation(device.binding_generation));
      this.setState(id, 'confirmed');
      // A successful retry may omit the document. The app can recover through heartbeat.
      return { state: 'paired', device_id: device.id, binding_generation: device.binding_generation,
        country_config: countryConfig(device.country_config, device.binding_generation) };
    });
  }

  /** Keep the generation captured on the phone. Never substitute a later binding. */
  async withBinding(id, captured, work) {
    requireInput(generation(captured), 'Send the binding generation from this connection.');
    return this.exclusive(id, async () => {
      const device = await this.requireMine(id);
      if (!this.isMine(device)) fail(404, 'not_found', 'This device is not paired with you.');
      if (device.binding_generation !== captured) fail(409, 'stale_binding', 'The pairing changed. Connect again.');
      return work(device);
    });
  }

  /** Relay only country synchronization from the verified Bluetooth connection. */
  async syncCountry(id, input) {
    requireInput(onlyFields(input, ['binding_generation', 'firmware_version', 'force', 'state']) &&
      firmware(input.firmware_version) && (input.force === undefined || typeof input.force === 'boolean') &&
      (input.state === undefined || validCountryState(input.state)), 'Check the country synchronization request.');
    const { binding_generation, firmware_version, force = false, state } = input;
    return this.withBinding(id, binding_generation, async () => {
      const result = await this.bota('POST', `/devices/${id}/heartbeat`, {
        connection_type: ['ble'], firmware_version,
        country_sync: { protocol_version: 1, binding_generation, expected_end_user_id: this.config.endUserId, force, state },
      });
      if (result?.country_sync_result === 'stale_binding') fail(409, 'stale_binding', 'The pairing changed. Connect again.');
      if (result?.country_sync_result !== 'accepted') fail(502, 'country_unavailable', 'Could not sync the project country.');
      const config = countryConfig(result.country_config, binding_generation);
      if (force || result.country_config !== undefined) requireAnswer(config?.expected_firmware_version === firmware_version);
      return { country_sync_result: 'accepted', country_config: config };
    });
  }

  /** One grant per action. Network names, passwords and saved profiles stay on the phone and device. */
  async wifiGrant(id, input) {
    requireInput(onlyFields(input, ['binding_generation', 'protocol_version', 'action', 'auth_nonce']) &&
      [2, 3].includes(input.protocol_version) && ['set', 'disconnect', 'forget', 'list_saved'].includes(input.action) &&
      typeof input.auth_nonce === 'string' && /^[0-9a-f]{32}$/.test(input.auth_nonce) && !/^0+$/.test(input.auth_nonce),
      'Send the Wi-Fi protocol version, action and a fresh device nonce.');
    const { binding_generation, protocol_version, action, auth_nonce } = input;
    return this.withBinding(id, binding_generation, async (device) => {
      let grant;
      try {
        grant = await this.bota('POST', `/devices/${id}/wifi-config/grant`, {
          end_user_id: this.config.endUserId, binding_generation, protocol_version, action, auth_nonce,
        });
      } catch (error) {
        if (error.code !== 'outcome_unknown') throw error;
        fail(502, 'wifi_grant_unavailable', 'The grant did not arrive. Start again with a fresh device nonce.');
      }
      requireAnswer(grant?.format === `bota-wifi-config-v${protocol_version}` && grant.action === action &&
        grant.auth_nonce === auth_nonce && grant.binding_generation === binding_generation &&
        typeof device.serial_number === 'string' && grant.serial_number === device.serial_number &&
        decimalId(grant.request_id) && typeof grant.expires_at === 'string' && Date.parse(grant.expires_at) > Date.now() &&
        base64Bytes(grant.envelope_base64, protocol_version === 3 ? 541 : 509) && base64Bytes(grant.key_base64, 32));
      const { format, envelope_base64, key_base64, request_id, serial_number, expires_at } = grant;
      return { format, envelope_base64, key_base64, request_id, serial_number, expires_at, binding_generation, action, auth_nonce };
    });
  }

  /** Cancels an unfinished pairing. Bota also accepts this after a confirm, so check who owns the device. */
  async abort(id) {
    const row = this.pairing(id);
    return this.exclusive(row.device_id, async () => {
      await this.bota('POST', `/devices/${row.device_id}/bind/${row.attempt_id}/abort`);
      const paired = this.isMine(await this.getDevice(row.device_id));
      this.setState(id, paired ? 'confirmed' : 'aborted');
      return { state: paired ? 'paired' : 'cancelled' };
    });
  }

  /**
   * Clearing a credential keeps the recordings on the device. Allow it only when the last pairing
   * recorded here was for this user. Otherwise the recordings may belong to someone else.
   */
  requirePreviousPairing(deviceId, currentId = null) {
    const previous = this.db.prepare('SELECT end_user_id FROM pairings WHERE device_id=? AND id IS NOT ? ORDER BY rowid DESC LIMIT 1')
      .get(deviceId, currentId);
    if (previous?.end_user_id !== this.config.endUserId) {
      fail(409, 'reset_required', 'This device may hold recordings from someone else. Factory reset it before pairing.');
    }
  }

  /** The device may hold a credential from this user's earlier pairing. This lets the SDK clear it. */
  async pairingGrant(id, input) {
    const row = this.pairing(id);
    if (row.state !== 'prepared') fail(409, 'pairing_ended', 'This pairing is not open. Start again.');
    this.requirePreviousPairing(row.device_id, id);
    const device = await this.getDevice(row.device_id);
    if (device.status !== 'unbound') fail(409, 'device_unavailable', 'This device is paired.');
    return this.grant(row.device_id, input);
  }

  async deviceGrant(id, input) {
    const device = await this.requireMine(id);
    if (device.status === 'unbound') fail(409, 'already_unpaired', 'This device is already unpaired.');
    return this.grant(id, input);
  }

  async grant(deviceId, input) {
    requireInput(/^[0-9a-f]{32}$/.test(input?.nonce_d ?? ''), 'Send the nonce read from the device.');
    const grant = await this.bota('POST', `/devices/${deviceId}/deprovision-grant`, { nonce_d: input.nonce_d });
    requireAnswer(typeof grant?.grant_blob === 'string' && grant.grant_blob.length > 0);
    return { grant_blob: grant.grant_blob };
  }

  async requireMine(id) {
    requireInput(DEVICE_ID.test(id), 'Unknown device.');
    let device;
    try { device = await this.getDevice(id); }
    catch (error) { if (error.botaStatus !== 404) throw error; }
    if (device && this.isMine(device)) return device;
    const known = this.db.prepare('SELECT 1 FROM pairings WHERE device_id=? AND end_user_id=?').get(id, this.config.endUserId);
    return known && device?.status === 'unbound' ? device : fail(404, 'not_found', 'This device is not paired with you.');
  }

  /** Call this after the device reports that it cleared its pairing. Recordings are kept. Safe to repeat. */
  async unpair(id) {
    return this.exclusive(id, async () => {
      if ((await this.requireMine(id)).status === 'unbound') return { state: 'unpaired' };
      const device = await this.bota('POST', `/devices/${id}/unbind`);
      requireAnswer(device?.id === id && device.status === 'unbound');
      return { state: 'unpaired' };
    });
  }
}
