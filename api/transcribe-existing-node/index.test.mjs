import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./index.mjs', import.meta.url));

/** Runs the CLI against a local API that answers every transcription with `provider`. */
async function run(t, { requested, provider, journal }) {
  const directory = mkdtempSync(join(tmpdir(), 'transcribe-existing-'));
  if (process.platform !== 'win32') chmodSync(directory, 0o700);
  const statePath = join(directory, 'transcription.sqlite');
  const posts = [];
  const server = createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    if (request.method === 'POST') posts.push(JSON.parse(body));
    const value = request.url.startsWith('/v1/recordings/')
      ? { id: 'rec_test', end_user_id: 'eu_test', status: 'uploaded' }
      : { id: 'txn_test', recording_id: 'rec_test', status: 'completed', provider, language: 'en', word_count: 1, full_text: 'Hello' };
    response.writeHead(request.method === 'POST' ? 201 : 200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify(value));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => { server.close(); rmSync(directory, { recursive: true, force: true }); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  if (journal) {
    const db = new DatabaseSync(statePath);
    db.exec(`CREATE TABLE operation (
      id INTEGER PRIMARY KEY CHECK(id=1), scope TEXT NOT NULL,
      phase TEXT NOT NULL CHECK(phase IN ('ready','uncertain','known')), transcription_id TEXT)`);
    db.prepare('INSERT INTO operation VALUES (1,?,?,?)').run(
      JSON.stringify([origin, '/v1', 'project_test', 'eu_test', 'rec_test', '', requested]), journal.phase, journal.id ?? null);
    db.close();
    chmodSync(statePath, 0o600);
  }
  const child = spawn(process.execPath, [script], { env: {
    ...process.env, BOTA_API_ORIGIN: origin, BOTA_API_KEY: 'sk_test_local', BOTA_PROJECT_ID: 'project_test',
    BOTA_END_USER_ID: 'eu_test', BOTA_RECORDING_ID: 'rec_test', BOTA_TRANSCRIPTION_LANGUAGE: '',
    BOTA_TRANSCRIPTION_PROVIDER: requested, TRANSCRIPTION_STATE_PATH: statePath,
  } });
  let stdout = ''; let stderr = '';
  child.stdout.on('data', (chunk) => { stdout += chunk; });
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  const code = await new Promise((done) => child.on('close', done));
  return { code, stdout, stderr, posts, journalExists: existsSync(statePath) };
}

test('a supported provider is requested once and reported', async (t) => {
  const result = await run(t, { requested: 'deepgram', provider: 'deepgram' });
  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(result.posts, [{ recording_id: 'rec_test', provider: 'deepgram' }]);
  assert.equal(JSON.parse(result.stdout).provider, 'deepgram');
});

test('Whisper is refused for a new job before a journal or request exists', async (t) => {
  const result = await run(t, { requested: 'whisper', provider: 'deepgram' });
  assert.equal(result.code, 1);
  assert.match(result.stderr, /Whisper is retired/);
  assert.deepEqual(result.posts, []);
  assert.equal(result.journalExists, false);
});

test('Whisper is refused when an existing journal has not created a job', async (t) => {
  const result = await run(t, { requested: 'whisper', provider: 'deepgram', journal: { phase: 'ready' } });
  assert.equal(result.code, 1);
  assert.match(result.stderr, /Whisper is retired/);
  assert.deepEqual(result.posts, []);
});

test('a job that already started on Whisper still resumes with GET only', async (t) => {
  const result = await run(t, { requested: 'whisper', provider: 'whisper', journal: { phase: 'known', id: 'txn_test' } });
  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(result.posts, []);
  assert.equal(JSON.parse(result.stdout).provider, 'whisper');
});
