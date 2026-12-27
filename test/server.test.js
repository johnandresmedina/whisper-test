import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { UserError } from '../lib/errors.js';
import { createServer } from '../server.js';

async function start(t, runTranscribe) {
  const tempRoot = await mkdtemp(path.join(tmpdir(), 'server-test-'));
  const server = createServer({ getModel: async (m) => m.file, runTranscribe, tempRoot });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (init = {}, query = 'language=en&quality=fast') =>
    fetch(`${base}/api/transcribe?${query}`, { method: 'POST', body: 'audio', ...init });
  return { base, post, tempRoot };
}
const events = async (res) => (await res.text()).trim().split('\n').map((l) => JSON.parse(l));
async function until(check) {
  for (let i = 0; i < 100; i++) { if (await check()) return; await new Promise((r) => setTimeout(r, 20)); }
  assert.fail('timed out');
}

test('passes the upload through and removes it afterwards', async (t) => {
  let seen;
  const { post, tempRoot } = await start(t, async ({ input }) => {
    seen = await readFile(input, 'utf8');
    return { language: 'English', segments: [] };
  });
  assert.deepEqual((await events(await post())).at(-1), { type: 'result', language: 'English', segments: [] });
  assert.equal(seen, 'audio');
  assert.deepEqual(await readdir(tempRoot), []);
});

test('shows friendly errors and hides internal ones', async (t) => {
  const errors = [new UserError('No audio.'), new Error('secret path')];
  t.mock.method(console, 'error', () => {});
  const { post, tempRoot } = await start(t, async () => { throw errors.shift(); });
  assert.equal((await events(await post())).at(-1).message, 'No audio.');
  assert.doesNotMatch((await events(await post())).at(-1).message, /secret/);
  assert.deepEqual(await readdir(tempRoot), []);
});

test('one at a time, and cancelling frees it up', async (t) => {
  let running = false;
  const { post, tempRoot } = await start(t, ({ signal }) => new Promise((_, reject) => {
    running = true;
    signal.addEventListener('abort', () => reject(signal.reason));
  }));
  const cancel = new AbortController();
  post({ signal: cancel.signal }).then((r) => r.text()).catch(() => {});
  await until(() => running);
  assert.equal((await post()).status, 409);
  cancel.abort();
  await until(async () => (await readdir(tempRoot)).length === 0);
  running = false;
  const second = new AbortController();
  post({ signal: second.signal }).then((r) => r.text()).catch(() => {});
  await until(() => running);
  second.abort();
});

test('rejects other sites, unknown options and unknown paths', async (t) => {
  const { base, post } = await start(t);
  assert.equal((await post({ headers: { origin: 'https://evil.example' } })).status, 403);
  assert.equal((await post({}, 'language=xx&quality=fast')).status, 400);
  assert.equal((await fetch(`${base}/package.json`)).status, 404);
  const status = await new Promise((r) => http.get(base, { headers: { host: 'evil.example' } }, (res) => { res.resume(); r(res.statusCode); }));
  assert.equal(status, 403);
});
