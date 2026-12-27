import { createWriteStream } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { UserError } from './lib/errors.js';
import { ensureModel, hasModel, QUALITIES, SPEECH_DETECTOR } from './lib/models.js';
import { LANGUAGES, transcribe } from './lib/transcribe.js';

const PAGES = {
  '/': ['index.html', 'text/html'],
  '/style.css': ['style.css', 'text/css'],
  '/app.js': ['app.js', 'text/javascript'],
  '/format.js': ['format.js', 'text/javascript'],
};

// Other websites open in the same browser must not be able to reach this server.
function isLocal(req) {
  const { host = '', origin } = req.headers;
  return /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) && (!origin || origin === `http://${host}`);
}

export function createServer(tools = {}) {
  const { getModel = ensureModel, runTranscribe = transcribe, tempRoot = tmpdir() } = tools;
  let busy = false;

  function sendJson(res, status, body) {
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  }

  async function handleTranscribe(req, res, params) {
    const quality = params.get('quality');
    const language = params.get('language');
    if (!Object.hasOwn(QUALITIES, quality) || !Object.hasOwn(LANGUAGES, language)) {
      req.resume();
      return sendJson(res, 400, { message: 'Choose a language and quality from the lists.' });
    }
    if (busy) {
      req.resume();
      return sendJson(res, 409, { message: 'Another transcription is running. Wait for it to finish, or cancel it.' });
    }

    busy = true;
    const abort = new AbortController();
    const { signal } = abort;
    res.on('close', () => abort.abort());
    const send = (event) => res.writable && res.write(`${JSON.stringify(event)}\n`);
    let last;
    const step = (stage) => (percent) => {
      if (last === stage + percent) return;
      last = stage + percent;
      send({ type: 'progress', stage, percent });
    };

    let workDir;
    try {
      workDir = await mkdtemp(path.join(tempRoot, 'transcriber-'));
      const input = path.join(workDir, 'upload');
      await pipeline(req, createWriteStream(input), { signal });
      res.writeHead(200, { 'content-type': 'application/x-ndjson' });

      const detector = await getModel(SPEECH_DETECTOR, { signal });
      const model = await getModel(QUALITIES[quality], { signal, onProgress: step('download') });
      step('listen')(0);
      const result = await runTranscribe({
        input, workDir, model, detector, language, signal,
        onAudio: (audio) => send({ type: 'audio', ...audio }),
        onProgress: step('listen'),
      });
      send({ type: 'result', ...result });
    } catch (err) {
      if (!signal.aborted) {
        if (!(err instanceof UserError)) console.error(err);
        const message = err instanceof UserError ? err.message : 'The transcription stopped unexpectedly. Try again, or try a different quality.';
        if (!res.headersSent) res.writeHead(200, { 'content-type': 'application/x-ndjson' });
        send({ type: 'error', message });
      }
    } finally {
      if (workDir) await rm(workDir, { recursive: true, force: true });
      busy = false;
      res.end();
    }
  }

  const server = http.createServer(async (req, res) => {
    try {
      if (!isLocal(req)) return sendJson(res, 403, { message: 'This app only answers this computer.' });
      res.setHeader('cache-control', 'no-store');
      res.setHeader('content-security-policy', "default-src 'self'; media-src blob:; img-src 'self' data:");
      const url = new URL(req.url, 'http://localhost');

      if (req.method === 'POST' && url.pathname === '/api/transcribe') {
        return await handleTranscribe(req, res, url.searchParams);
      }
      if (req.method === 'GET' && url.pathname === '/api/options') {
        const qualities = await Promise.all(Object.entries(QUALITIES).map(async ([id, q]) => ({
          id, label: q.label, megabytes: Math.round(q.size / 1e6), ready: await hasModel(q),
        })));
        return sendJson(res, 200, { languages: Object.entries(LANGUAGES), qualities });
      }
      if (req.method === 'GET' && Object.hasOwn(PAGES, url.pathname)) {
        const [file, type] = PAGES[url.pathname];
        const body = await readFile(path.join(import.meta.dirname, 'public', file));
        return res.writeHead(200, { 'content-type': `${type}; charset=utf-8` }).end(body);
      }
      sendJson(res, 404, { message: 'Not found.' });
    } catch (err) {
      console.error(err);
      if (!res.headersSent) sendJson(res, 500, { message: 'Something went wrong in the app.' });
      else res.end();
    }
  });
  server.requestTimeout = 0;
  return server;
}

if (import.meta.main) {
  const port = Number(process.env.PORT) || 4173;
  const server = createServer();
  server.on('error', (err) => {
    console.error(err.code === 'EADDRINUSE' ? `Port ${port} is in use. Try: PORT=${port + 1} pnpm start` : err);
    process.exit(1);
  });
  server.listen(port, '127.0.0.1', () => console.log(`Transcriber is ready at http://localhost:${port}`));
}
