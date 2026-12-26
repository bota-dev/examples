import { DatabaseSync } from 'node:sqlite';

const ACTIONS = ['start_recording', 'stop_recording'];
const STATUSES = ['pending', 'delivered', 'executed', 'failed', 'expired', 'cancelled'];
const DEVICE_ID = /^dev_[A-Za-z0-9]+$/;
const COMMAND_ID = /^cmd_[A-Za-z0-9]+$/;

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
 * Starts and stops recordings on one end user's devices through the public Bota API.
 * The database remembers each request, so repeating one never sends a second command.
 */
export class RecordingControl {
  constructor(config, { database = ':memory:', fetchImpl = fetch, now = Date.now } = {}) {
    this.config = config;
    this.fetch = fetchImpl;
    this.now = now;
    this.db = new DatabaseSync(database);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS requests (
        id TEXT PRIMARY KEY, end_user_id TEXT NOT NULL, device_id TEXT NOT NULL, type TEXT NOT NULL,
        ttl_seconds INTEGER NOT NULL, deadline INTEGER NOT NULL, command_id TEXT UNIQUE)`);
  }

  close() { this.db.close(); }

  /** Calls Bota. An `outcome_unknown` error means the request may have worked. */
  async bota(method, path, body) {
    let response; let text;
    try {
      response = await this.fetch(this.config.apiBase + path, {
        method, redirect: 'error', signal: AbortSignal.timeout(10_000),
        headers: { Authorization: `Bearer ${this.config.apiKey}`, Accept: 'application/json',
          ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      text = await response.text();
    } catch {
      fail(502, 'outcome_unknown', 'Bota did not answer.');
    }
    if (response.status >= 500) fail(502, 'outcome_unknown', 'Bota could not finish the request.');
    if (!response.ok) {
      const error = new RequestError(response.status === 429 ? 429 : 502, 'bota_rejected',
        'Bota refused the request. Check the key and its scopes.');
      error.botaStatus = response.status;
      throw error;
    }
    try { return JSON.parse(text); } catch { return requireAnswer(false); }
  }

  isMine(device) { return device?.status === 'bound' && device.end_user_id === this.config.endUserId; }

  async myDevice(id) {
    let device;
    try { device = await this.bota('GET', `/devices/${id}`); }
    catch (error) { if (error.botaStatus !== 404) throw error; }
    requireAnswer(!device || device.id === id);
    return this.isMine(device) ? device : fail(404, 'not_found', 'This device is not paired with you.');
  }

  async devices(cursor) {
    requireInput(cursor === null || /^[\x21-\x7e]{1,1024}$/.test(cursor), 'Check the cursor.');
    const query = new URLSearchParams({ end_user_id: this.config.endUserId, limit: '100', ...(cursor ? { cursor } : {}) });
    const page = await this.bota('GET', `/devices?${query}`);
    requireAnswer(Array.isArray(page?.data) && page.data.every((device) => DEVICE_ID.test(device?.id ?? '')) &&
      (!page.has_more || typeof page.next_cursor === 'string'));
    return {
      data: page.data.filter((device) => this.isMine(device))
        .map((device) => ({ id: device.id, name: device.name || device.serial_number })),
      has_more: page.has_more === true,
      ...(page.has_more ? { next_cursor: page.next_cursor } : {}),
    };
  }

  /** The device's last report. It can be old, so always show `last_heartbeat_at` with it. */
  async state(id) {
    const device = await this.myDevice(id);
    const recording = device.recording_state;
    return { device_id: device.id, battery_percent: device.battery_percent ?? null,
      last_heartbeat_at: device.last_heartbeat_at ?? null,
      recording_state: recording && { device_state: recording.device_state ?? null,
        recording_id: recording.recording_id ?? null, started_at: recording.started_at ?? null } };
  }

  /** Send the same `idempotency_key` again when an answer was lost. It never starts a second recording. */
  async send(deviceId, input) {
    requireInput(ACTIONS.includes(input?.type), 'Send start_recording or stop_recording.');
    requireInput(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(input.idempotency_key ?? ''), 'Send a UUID as idempotency_key.');
    const ttl = input.ttl_seconds ?? 60;
    requireInput(Number.isInteger(ttl) && ttl >= 10 && ttl <= 300, 'Send ttl_seconds from 10 to 300.');
    await this.myDevice(deviceId);
    const id = input.idempotency_key;
    this.db.prepare('INSERT OR IGNORE INTO requests VALUES (?,?,?,?,?,?,NULL)')
      .run(id, this.config.endUserId, deviceId, input.type, ttl, this.now() + ttl * 1000);
    const row = this.db.prepare('SELECT * FROM requests WHERE id=?').get(id);
    if (row.end_user_id !== this.config.endUserId || row.device_id !== deviceId || row.type !== input.type) {
      fail(409, 'key_reused', 'Use a new idempotency_key for a new request.');
    }
    if (row.command_id) return this.readCommand(row);
    // Bota would treat a late repeat as a new command, so the user has to ask again.
    if (this.now() >= row.deadline) fail(409, 'request_expired', 'This request is too old. Check the device, then try again.');
    let command;
    try {
      command = await this.bota('POST', `/devices/${deviceId}/commands`,
        { type: row.type, idempotency_key: row.id, ttl_seconds: row.ttl_seconds });
    } catch (error) {
      if (error.botaStatus === 409) fail(409, 'not_now', 'The device is already doing this, or another command is still running.');
      if (error.botaStatus === 400) {
        fail(409, 'device_unavailable', 'The device cannot take commands now. Check that it is on, online and has current firmware.');
      }
      throw error;
    }
    const result = this.present(command, row);
    this.db.prepare('UPDATE requests SET command_id=? WHERE id=?').run(command.id, row.id);
    return result;
  }

  async command(deviceId, commandId) {
    await this.myDevice(deviceId);
    const row = this.db.prepare('SELECT * FROM requests WHERE command_id=? AND device_id=? AND end_user_id=?')
      .get(commandId, deviceId, this.config.endUserId);
    return this.readCommand(row ?? fail(404, 'not_found', 'Unknown command.'));
  }

  async readCommand(row) {
    return this.present(await this.bota('GET', `/devices/${row.device_id}/commands/${row.command_id}`), row);
  }

  /** Recent commands that this user sent through this backend, newest first. */
  async commands(deviceId) {
    await this.myDevice(deviceId);
    const page = await this.bota('GET', `/devices/${deviceId}/commands?limit=100`);
    requireAnswer(Array.isArray(page?.data));
    const rows = new Map(this.db.prepare('SELECT * FROM requests WHERE device_id=? AND end_user_id=? AND command_id IS NOT NULL')
      .all(deviceId, this.config.endUserId).map((row) => [row.command_id, row]));
    return { data: page.data.filter((command) => rows.has(command?.id)).map((command) => this.present(command, rows.get(command.id))) };
  }

  /** Bota's answer also holds a delivery credential. Pass on only the fields the user needs. */
  present(command, row) {
    requireAnswer(COMMAND_ID.test(command?.id ?? '') && (!row.command_id || command.id === row.command_id) &&
      command.device_id === row.device_id && command.type === row.type && STATUSES.includes(command.status));
    return { id: command.id, device_id: command.device_id, type: command.type, status: command.status,
      expires_at: command.expires_at ?? null, executed_at: command.executed_at ?? null, created_at: command.created_at ?? null,
      // The Apple Watch package finds a request again by this field.
      params: { metadata: { watch_request_id: row.id } } };
  }
}
