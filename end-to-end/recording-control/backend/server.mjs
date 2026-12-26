import { timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as createSecureServer } from 'node:https';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readConfig, RecordingControl, RequestError } from './control.mjs';

const DEVICE = '(dev_[A-Za-z0-9]+)';
const routes = [
  ['GET', /^\/api\/devices$/, (control, _match, _body, query) => control.devices(query.get('cursor'))],
  ['GET', new RegExp(`^/api/devices/${DEVICE}/state$`), (control, [, id]) => control.state(id)],
  ['GET', new RegExp(`^/api/devices/${DEVICE}/commands$`), (control, [, id]) => control.commands(id)],
  ['POST', new RegExp(`^/api/devices/${DEVICE}/commands$`), (control, [, id], body) => control.send(id, body)],
  ['GET', new RegExp(`^/api/devices/${DEVICE}/commands/(cmd_[A-Za-z0-9]+)$`), (control, [, id, command]) => control.command(id, command)],
];

const page = (name, type) => [readFileSync(new URL(`./public/${name}`, import.meta.url)), `${type}; charset=utf-8`];
const files = new Map([
  ['/', page('index.html', 'text/html')],
  ['/app.js', page('app.js', 'text/javascript')],
  ['/recording.js', page('recording.js', 'text/javascript')],
  ['/style.css', page('style.css', 'text/css')],
]);

async function readBody(request) {
  const chunks = []; let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > 16 * 1024) throw new RequestError(413, 'request_too_large', 'The request is too large.');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new RequestError(400, 'invalid_request', 'Send JSON.'); }
}

export function createApp(control, appToken, tls) {
  const expected = Buffer.from(`Bearer ${appToken}`);
  const handle = async (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    const send = (status, value) => {
      response.setHeader('Content-Type', 'application/json');
      response.statusCode = status; response.end(JSON.stringify(value));
    };
    try {
      const url = new URL(request.url, 'http://localhost');
      const file = request.method === 'GET' && files.get(url.pathname);
      if (file) {
        response.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'");
        response.setHeader('Content-Type', file[1]);
        return response.end(file[0]);
      }
      // Replace this shared secret with your own sign-in, and take the end user from it.
      const given = Buffer.from(request.headers.authorization ?? '');
      if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw new RequestError(401, 'unauthorized', 'Check the access token.');
      for (const [method, pattern, run] of routes) {
        const match = method === request.method && pattern.exec(url.pathname);
        if (match) return send(200, await run(control, match, method === 'POST' ? await readBody(request) : null, url.searchParams));
      }
      throw new RequestError(404, 'not_found', 'Unknown route.');
    } catch (error) {
      if (error instanceof RequestError) return send(error.status, { error: { code: error.code, message: error.message } });
      console.error('Unexpected error:', error?.name);
      send(500, { error: { code: 'internal_error', message: 'The request failed.' } });
    }
  };
  return tls ? createSecureServer(tls, handle) : createServer(handle);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const config = readConfig(process.env);
    const port = Number(process.env.PORT || 8789);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Check PORT in .env.');
    const database = resolve(process.env.REQUESTS_DB || './data/requests.sqlite');
    mkdirSync(dirname(database), { recursive: true, mode: 0o700 });
    const control = new RecordingControl(config, { database });
    const { TLS_CERT_FILE: cert, TLS_KEY_FILE: key } = process.env;
    const tls = cert && key ? { cert: readFileSync(cert), key: readFileSync(key) } : undefined;
    const server = createApp(control, config.appToken, tls);
    server.listen(port, '127.0.0.1', () => console.log(`Recording control: ${tls ? 'https' : 'http'}://127.0.0.1:${port}`));
    const stop = () => server.close(() => { control.close(); process.exit(0); });
    process.once('SIGINT', stop); process.once('SIGTERM', stop);
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
