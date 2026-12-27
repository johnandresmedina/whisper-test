import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ensureModel } from '../lib/models.js';

const body = 'pretend model';
const model = { file: 'm.bin', url: 'https://example.test/m', size: body.length, sha256: createHash('sha256').update(body).digest('hex') };
const tempDir = () => mkdtemp(path.join(tmpdir(), 'models-test-'));

test('downloads once, then reuses the file', async () => {
  const dir = await tempDir();
  let calls = 0;
  const fetch = async () => { calls++; return new Response(body); };
  const file = await ensureModel(model, { dir, fetch });
  await ensureModel(model, { dir, fetch });
  assert.equal(await readFile(file, 'utf8'), body);
  assert.equal(calls, 1);
});

for (const [name, fetch] of [
  ['a truncated download', async () => new Response('pretend')],
  ['wrong contents', async () => new Response('pretend modem')],
  ['a server error', async () => new Response('no', { status: 503 })],
]) {
  test(`${name} leaves nothing behind`, async () => {
    const dir = await tempDir();
    await assert.rejects(ensureModel(model, { dir, fetch }), /didn’t download/);
    assert.deepEqual(await readdir(dir), []);
  });
}
