import { timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { BindingService, readConfig, RequestError } from './binding.mjs';

const UUID = '([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})';
const DEVICE = '(dev_[A-Za-z0-9]+)';
const routes = [
  ['GET', /^\/api\/devices$/, (service, _match, _body, query) => service.lookup(query.get('serial_number'))],
  ['POST', /^\/api\/pairings$/, (service, _match, body) => service.start(body)],
  ['POST', new RegExp(`^/api/pairings/${UUID}/confirm$`), (service, [, id]) => service.confirm(id)],
  ['POST', new RegExp(`^/api/pairings/${UUID}/abort$`), (service, [, id]) => service.abort(id)],
  ['POST', new RegExp(`^/api/pairings/${UUID}/grant$`), (service, [, id], body) => service.pairingGrant(id, body)],
  ['POST', new RegExp(`^/api/devices/${DEVICE}/grant$`), (service, [, id], body) => service.deviceGrant(id, body)],
  ['POST', new RegExp(`^/api/devices/${DEVICE}/country-sync$`), (service, [, id], body) => service.syncCountry(id, body)],
  ['POST', new RegExp(`^/api/devices/${DEVICE}/wifi-config/grant$`), (service, [, id], body) => service.wifiGrant(id, body)],
  ['POST', new RegExp(`^/api/devices/${DEVICE}/unpair$`), (service, [, id]) => service.unpair(id)],
];

async function readBody(request) {
  const chunks = []; let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > 16 * 1024) throw new RequestError(413, 'request_too_large', 'The request is too large.');
    chunks.push(chunk);
  }
  if (!length) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new RequestError(400, 'invalid_request', 'Send JSON.'); }
}

export function createApp(service, appToken) {
  const expected = Buffer.from(`Bearer ${appToken}`);
  return createServer(async (request, response) => {
    response.setHeader('Content-Type', 'application/json');
    response.setHeader('Cache-Control', 'no-store');
    const send = (status, value) => { response.statusCode = status; response.end(JSON.stringify(value)); };
    try {
      // Replace this shared secret with your own sign-in, and take the end user from it.
      const given = Buffer.from(request.headers.authorization ?? '');
      if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw new RequestError(401, 'unauthorized', 'Sign in first.');
      const url = new URL(request.url, 'http://localhost');
      for (const [method, pattern, run] of routes) {
        const match = method === request.method && pattern.exec(url.pathname);
        if (match) return send(200, await run(service, match, method === 'POST' ? await readBody(request) : null, url.searchParams));
      }
      throw new RequestError(404, 'not_found', 'Unknown route.');
    } catch (error) {
      if (error instanceof RequestError) return send(error.status, { error: { code: error.code, message: error.message } });
      console.error('Unexpected error:', error?.name);
      send(500, { error: { code: 'internal_error', message: 'The request failed. Try the same step again.' } });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const config = readConfig(process.env);
    const port = Number(process.env.PORT || 8788);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Check PORT in .env.');
    const database = resolve(process.env.PAIRINGS_DB || './data/pairings.sqlite');
    mkdirSync(dirname(database), { recursive: true, mode: 0o700 });
    const service = new BindingService(config, { database });
    const server = createApp(service, config.appToken);
    server.listen(port, '127.0.0.1', () => console.log(`Device binding backend: http://127.0.0.1:${port}`));
    const stop = () => server.close(() => { service.close(); process.exit(0); });
    process.once('SIGINT', stop); process.once('SIGTERM', stop);
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
