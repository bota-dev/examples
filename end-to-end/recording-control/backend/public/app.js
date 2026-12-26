import { controls, describeState, runCommand } from './recording.js';

const element = (id) => document.getElementById(id);
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
const say = (text) => { element('message').textContent = text; };
let token = ''; // Kept in memory only. Use your own sign-in here.
let state = null;
let busy = false;

async function api(method, path, body) {
  let response;
  try {
    response = await fetch(path, { method, signal: AbortSignal.timeout(25_000),
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}) });
  } catch {
    throw Object.assign(new Error('The backend did not answer.'), { retry: true });
  }
  const value = await response.json().catch(() => null);
  if (response.ok && value) return value;
  throw Object.assign(new Error(value?.error?.message ?? 'The request failed.'), { retry: response.status >= 500 || response.status === 429 });
}

function show() {
  const allowed = controls(state, busy);
  element('start').disabled = !allowed.start;
  element('stop').disabled = !allowed.stop;
  element('device').disabled = busy;
  const { label, seen } = state ? describeState(state) : { label: 'Loading…', seen: '' };
  element('state').textContent = label;
  element('seen').textContent = seen;
}

async function refresh() {
  const id = element('device').value;
  const latest = await api('GET', `/api/devices/${id}/state`);
  if (id === element('device').value) { state = latest; show(); }
}

async function keepFresh() {
  for (;;) {
    if (!document.hidden) await refresh().catch((error) => { if (!busy) say(error.message); });
    await wait(5000);
  }
}

element('sign-in').addEventListener('submit', async (event) => {
  event.preventDefault();
  token = element('token').value;
  say('');
  try {
    const devices = [];
    for (let cursor = '', more = true; more;) {
      const page = await api('GET', `/api/devices${cursor && `?cursor=${encodeURIComponent(cursor)}`}`);
      devices.push(...page.data);
      more = page.has_more; cursor = page.next_cursor;
    }
    if (!devices.length) return say('No device is paired with this user yet.');
    element('device').replaceChildren(...devices.map((device) => new Option(device.name, device.id)));
    element('sign-in').hidden = true;
    element('panel').hidden = false;
    keepFresh();
  } catch (error) { say(error.message); }
});

element('device').addEventListener('change', () => {
  state = null; say(''); show();
  refresh().catch((error) => say(error.message));
});

for (const [id, type] of [['start', 'start_recording'], ['stop', 'stop_recording']]) {
  element(id).addEventListener('click', async () => {
    busy = true; show(); say('Sending…');
    try { await runCommand(api, element('device').value, type, { onUpdate: say, wait }); }
    catch (error) { say(error.message); }
    busy = false;
    await refresh().catch(() => show());
  });
}
