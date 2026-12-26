import { createServer } from 'node:http';
const dev = (id, serial, name, st) => ({ id, serial_number: serial, name, status: 'bound', end_user_id: 'eu_me', battery_percent: 80, state: st, seen: 0 });
const devices = [dev('dev_1', 'SN-0001', 'Front desk pin', 'idle'), dev('dev_2', 'SN-0002', null, 'idle')];
const commands = []; let lose = 1;
createServer(async (q, s) => {
  let b = ''; for await (const c of q) b += c;
  const u = new URL(q.url, 'http://x'); const [, , , id, cs, cid] = u.pathname.split('/');
  const out = (c, v) => { s.statusCode = c; s.end(JSON.stringify(v)); };
  const view = (d) => ({ ...d, last_heartbeat_at: new Date(Date.now() - (d.id === 'dev_2' ? 7200e3 : 4e3)).toISOString(), recording_state: { device_state: d.state } });
  const d = devices.find((x) => x.id === id);
  for (const c of commands) { const a = Date.now() - c.t; if (c.status !== 'executed') { c.status = a > 5000 ? 'executed' : a > 2500 ? 'delivered' : 'pending'; if (c.status === 'executed') devices[0].state = c.type === 'start_recording' ? 'recording' : 'idle'; } }
  if (!id) return out(200, { data: devices.map(view), has_more: false });
  if (!cs) return out(200, view(d));
  if (q.method === 'GET') return out(200, cid ? commands.find((c) => c.id === cid) : { data: commands });
  if (id === 'dev_2') return out(400, { error: {} });
  const i = JSON.parse(b); let c = commands.find((x) => x.k === i.idempotency_key);
  if (!c) { c = { id: 'cmd_' + (commands.length + 1), k: i.idempotency_key, device_id: id, type: i.type, status: 'pending', t: Date.now() }; commands.unshift(c); }
  if (lose-- > 0) return out(503, {});
  out(202, c);
}).listen(18999, '127.0.0.1');
