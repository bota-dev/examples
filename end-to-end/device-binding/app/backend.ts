export class BackendError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export type Ownership = { state: 'available' | 'yours' | 'unavailable'; device_id: string | null };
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

  async function call<T>(method: 'GET' | 'POST', path: string, body?: object): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60_000);
    let response: Response;
    let value: any;
    try {
      response = await fetchImpl(origin + path, {
        method,
        signal: controller.signal,
        headers: { Authorization: `Bearer ${appToken.trim()}`, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
      });
      value = await response.json();
    } catch {
      throw new BackendError('outcome_unknown', 'The backend did not answer.');
    } finally {
      clearTimeout(timer);
    }
    if (!response.ok) throw new BackendError(value?.error?.code ?? 'failed', value?.error?.message ?? 'The backend refused the request.');
    return value;
  }

  return {
    lookup: (serial: string) => call<Ownership>('GET', `/api/devices?serial_number=${encodeURIComponent(serial)}`),
    start: (device: { serial_number: string; model: string; pk_d: string; has_credential: boolean; firmware_version?: string }) =>
      call<StartedPairing>('POST', '/api/pairings', device),
    confirm: (pairingId: string) => call('POST', `/api/pairings/${pairingId}/confirm`),
    abort: (pairingId: string) => call('POST', `/api/pairings/${pairingId}/abort`),
    pairingGrant: (pairingId: string, nonce: string) =>
      call<{ grant_blob: string }>('POST', `/api/pairings/${pairingId}/grant`, { nonce_d: nonce }),
    deviceGrant: (deviceId: string, nonce: string) =>
      call<{ grant_blob: string }>('POST', `/api/devices/${deviceId}/grant`, { nonce_d: nonce }),
    unpair: (deviceId: string) => call('POST', `/api/devices/${deviceId}/unpair`),
  };
}
