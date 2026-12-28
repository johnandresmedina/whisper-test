import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { type NestNodeApplication, NodeAdapter } from '@nestjs/platform-node';
import { Test } from '@nestjs/testing';
import request, { type Response } from 'supertest';
import { expect, onTestFinished, test, vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { APP_OPTIONS, configureApp } from '../src/app.setup.js';
import { UserError } from '../src/common/user-error.js';
import type { SpeechModel } from '../src/models/model-catalog.js';
import { ModelsService } from '../src/models/models.service.js';
import { TEMP_ROOT } from '../src/transcription/transcription.service.js';
import type { TranscriptionEvent } from '../src/transcription/transcription.types.js';
import { WhisperService } from '../src/transcription/whisper.service.js';

async function start(
  transcribe: WhisperService['transcribe'] = async () => ({
    language: null,
    segments: [],
  }),
) {
  const tempRoot = await mkdtemp(path.join(tmpdir(), 'server-test-'));
  const testing = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ModelsService)
    .useValue({
      ensure: async (m: SpeechModel) => m.file,
      has: async () => true,
    })
    .overrideProvider(WhisperService)
    .useValue({ transcribe })
    .overrideProvider(TEMP_ROOT)
    .useValue(tempRoot)
    .compile();

  const app = testing.createNestApplication<NestNodeApplication>(new NodeAdapter(), {
    ...APP_OPTIONS,
    logger: false,
  });
  configureApp(app);
  await app.listen(0, '127.0.0.1');

  const server = app.getHttpServer();
  onTestFinished(() => {
    server.closeAllConnections();
    return app.close();
  });

  const get = (url: string) => request(server).get(url);
  // The reply is a stream of JSON lines, so it is kept as text.
  const post = (query = 'language=en&quality=fast') =>
    request(server).post(`/api/transcribe?${query}`).type('text/plain').buffer(true);

  return { get, post, tempRoot };
}

const lastEvent = (res: Response) =>
  JSON.parse(res.text.trim().split('\n').at(-1) ?? '') as TranscriptionEvent;

test('passes the upload through and removes it afterwards', async () => {
  let seen;
  const { post, tempRoot } = await start(async ({ input }) => {
    seen = await readFile(input, 'utf8');
    return { language: 'English', segments: [] };
  });

  const res = await post().send('audio').expect(200);
  expect(lastEvent(res)).toEqual({
    type: 'result',
    language: 'English',
    segments: [],
  });
  expect(seen).toBe('audio');
  expect(await readdir(tempRoot)).toEqual([]);
});

test.each([
  ['application/json', '{"a":1}'],
  ['application/x-www-form-urlencoded', 'a=1'],
])('%s uploads are treated as plain files', async (type, body) => {
  let seen;
  const { post } = await start(async ({ input }) => {
    seen = await readFile(input, 'utf8');
    return { language: null, segments: [] };
  });

  await post().type(type).send(body).expect(200);
  expect(seen).toBe(body);
});

test('shows friendly errors and hides internal ones', async () => {
  const errors = [new UserError('No audio.'), new Error('secret path')];
  const { post, tempRoot } = await start(async () => {
    throw errors.shift() ?? new Error('called too often');
  });

  expect(lastEvent(await post().send('audio'))).toEqual({
    type: 'error',
    message: 'No audio.',
  });

  const hidden = await post().send('audio');
  expect(lastEvent(hidden).type).toBe('error');
  expect(hidden.text).not.toMatch(/secret/);

  expect(await readdir(tempRoot)).toEqual([]);
});

test('one at a time, and cancelling frees it up', async () => {
  let running = false;
  const { post, tempRoot } = await start(
    ({ signal }) =>
      new Promise((_, reject) => {
        running = true;
        signal?.addEventListener('abort', () => reject(new Error('cancelled')));
      }),
  );

  const begin = async () => {
    running = false;
    const upload = post().send('audio');
    upload.end(() => {}); // sends it without waiting for the reply
    await vi.waitUntil(() => running);
    return () => upload.abort();
  };

  const cancel = await begin();
  const second = await post().send('audio').expect(409);
  expect(second.text).toMatch(/Another transcription is running/);

  cancel();
  await vi.waitUntil(async () => (await readdir(tempRoot)).length === 0);

  (await begin())();
});

test('serves the page and its options', async () => {
  const { get } = await start();

  await get('/')
    .expect(200, /<title>Transcriber<\/title>/)
    .expect('cache-control', 'no-store')
    .expect('content-security-policy', /default-src 'self'.*frame-ancestors 'none'/);

  const options = (await get('/api/options').expect(200)).body as {
    languages: string[][];
    qualities: { id: string }[];
  };
  expect(options.languages[0]).toEqual(['auto', 'Detect automatically']);
  expect(options.qualities.map((q) => q.id)).toEqual(['fast', 'balanced', 'best']);
});

test('rejects other sites, unknown options and unknown paths', async () => {
  const { get, post } = await start();

  await post().set('origin', 'https://evil.example').send('audio').expect(403);
  await get('/').set('host', 'evil.example').expect(403);

  for (const query of ['language=xx&quality=fast', 'language=en&quality=toString', '']) {
    const res = await post(query).send('audio').expect(400);
    expect(res.text).toMatch(/Choose a language and quality/);
  }

  await get('/package.json').expect(404);
});
