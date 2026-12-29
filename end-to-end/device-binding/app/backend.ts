export class BackendError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export type Binding = { device_id: string; binding_generation: number };
export type Ownership = ({ state: 'yours' } & Binding) | { state: 'available' | 'unavailable'; device_id: null };
export type CountryConfig = {
  protocol_version: 1; binding_generation: number; country_alpha2: string; country_revision: string;
  expected_firmware_version: string;
  document: { format: 'bota-country-config-v1'; encoding: 'base64url'; data: string };
};
type CountryReport = { status: 'applied'; country_alpha2: string; country_revision: string }
  | { status: 'failed'; attempted_revision: string; result: number };
export type WiFiAction = 'set' | 'disconnect' | 'list_saved' | 'forget';
type WiFiGrant = {
  format: 'bota-wifi-config-v2' | 'bota-wifi-config-v3'; envelope_base64: string; key_base64: string;
  action: WiFiAction; request_id: string; auth_nonce: string; binding_generation: number;
  serial_number: string; expires_at: string;
};
export type StartedPairing = { pairing_id: string; credential_envelope: string; expires_at: string };
export type Backend = ReturnType<typeof createBackend>;

/** Calls your own backend. The Bota API key stays there. */
export function createBackend(address: string, appToken: string, fetchImpl: typeof fetch = fetch) {
  const match = /^(https?):\/\/([A-Za-z0-9.-]+)(:\d+)?\/?$/.exec(address.trim());
  if (!match || (match[1] === 'http' && !['127.0.0.1', 'localhost'].includes(match[2]))) {
    throw new Error('Enter the backend address. Only a local backend may use http.');
  }
  if (!appToken.trim()) throw new Error('Enter the app token from the backend settings.');
  const origin = address.trim().replace(/\/$/, '');

  async function call<T>(method: 'GET' | 'POST', path: string, body?: object, signal?: AbortSignal): Promise<T> {
    const controller = new AbortController();
    const cancel = () => controller.abort();
    if (signal?.aborted) cancel();
    signal?.addEventListener('abort', cancel, { once: true });
    const timer = setTimeout(() => controller.abort(), 60_000);
    let response: Response;
    let value: any;
    try {
      response = await fetchImpl(origin + path, {
        method, redirect: 'error', cache: 'no-store',
        signal: controller.signal,
        headers: { Authorization: `Bearer ${appToken.trim()}`, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
      });
      try { value = await response.json(); }
      catch {
        if (!response.ok) throw new BackendError('failed', 'The backend refused the request.');
        throw new BackendError('outcome_unknown', 'The backend did not answer.');
      }
    } catch (error) {
      if (error instanceof BackendError) throw error;
      throw new BackendError('outcome_unknown', 'The backend did not answer.');
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
    }
    if (!response.ok) throw new BackendError(value?.error?.code ?? 'failed', value?.error?.message ?? 'The backend refused the request.');
    return value;
  }

  return {
    // Never forward the app token to a supplied URL. Preserve the backend's denial separately from an offline request.
    async post(path: string, body: object, signal: AbortSignal): Promise<unknown> {
      if (!/^\/api\/devices\/dev_[A-Za-z0-9]+\/(country-sync|wifi-config\/grant)$/.test(path)) {
        return { error: { code: 'forbidden' } };
      }
      try { return await call('POST', path, body, signal); }
      catch (error) {
        if (error instanceof BackendError && error.code !== 'outcome_unknown') return { error: { code: error.code } };
        throw error;
      }
    },
    lookup: (serial: string) => call<Ownership>('GET', `/api/devices?serial_number=${encodeURIComponent(serial)}`),
    start: (device: { serial_number: string; model: string; pk_d: string; has_credential: boolean; firmware_version?: string }) =>
      call<StartedPairing>('POST', '/api/pairings', device),
    confirm: (pairingId: string) =>
      call<Binding & { state: 'paired'; country_config?: CountryConfig }>('POST', `/api/pairings/${pairingId}/confirm`),
    abort: (pairingId: string) => call('POST', `/api/pairings/${pairingId}/abort`),
    pairingGrant: (pairingId: string, nonce: string) =>
      call<{ grant_blob: string }>('POST', `/api/pairings/${pairingId}/grant`, { nonce_d: nonce }),
    deviceGrant: (deviceId: string, nonce: string) =>
      call<{ grant_blob: string }>('POST', `/api/devices/${deviceId}/grant`, { nonce_d: nonce }),
    syncCountry: (deviceId: string, request: {
      binding_generation: number; firmware_version: string; force?: boolean; state?: CountryReport;
    }) => call<{ country_sync_result: string; country_config?: CountryConfig }>(
      'POST', `/api/devices/${deviceId}/country-sync`, request),
    wifiGrant: (deviceId: string, request: {
      protocol_version: 2 | 3; binding_generation: number; action: WiFiAction; auth_nonce: string;
    }) => call<WiFiGrant>('POST', `/api/devices/${deviceId}/wifi-config/grant`, request),
    unpair: (deviceId: string) => call('POST', `/api/devices/${deviceId}/unpair`),
  };
}
