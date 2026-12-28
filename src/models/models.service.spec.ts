import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { ModelsService } from './models.service.js';

const body = 'pretend model';
const model = {
  file: 'm.bin',
  url: 'https://example.test/m',
  size: body.length,
  sha256: createHash('sha256').update(body).digest('hex'),
};
const tempDir = () => mkdtemp(path.join(tmpdir(), 'models-test-'));

afterEach(() => vi.restoreAllMocks());

test('downloads once, then reuses the file', async () => {
  const models = new ModelsService(await tempDir());
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(body));

  const file = await models.ensure(model);
  await models.ensure(model);

  expect(await readFile(file, 'utf8')).toBe(body);
  expect(fetch).toHaveBeenCalledTimes(1);
});

const failures: [string, () => Response][] = [
  ['a truncated download', () => new Response('pretend')],
  ['wrong contents', () => new Response('pretend modem')],
  ['a server error', () => new Response('no', { status: 503 })],
];

for (const [name, respond] of failures) {
  test(`${name} leaves nothing behind`, async () => {
    const dir = await tempDir();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => respond());

    await expect(new ModelsService(dir).ensure(model)).rejects.toThrow(/didn’t download/);
    expect(await readdir(dir)).toEqual([]);
  });
}
