import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { UserError } from './errors.js';

export const MODEL_DIR = path.join(homedir(), '.cache', 'whisper-transcriber');

const WHISPER = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/';

export const QUALITIES = {
  fast: {
    label: 'Fast',
    file: 'ggml-base.bin',
    url: `${WHISPER}ggml-base.bin`,
    size: 147951465,
    sha256: '60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe',
  },
  balanced: {
    label: 'Balanced',
    file: 'ggml-large-v3-turbo-q5_0.bin',
    url: `${WHISPER}ggml-large-v3-turbo-q5_0.bin`,
    size: 574041195,
    sha256: '394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2',
  },
  best: {
    label: 'Best',
    file: 'ggml-large-v3-q5_0.bin',
    url: `${WHISPER}ggml-large-v3-q5_0.bin`,
    size: 1081140203,
    sha256: 'd75795ecff3f83b5faa89d1900604ad8c780abd5739fae406de19f23ecd98ad1',
  },
};

// Finds the parts of a recording that contain speech, so Whisper doesn't invent words in silence.
export const SPEECH_DETECTOR = {
  file: 'ggml-silero-v6.2.0.bin',
  url: 'https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v6.2.0.bin',
  size: 885098,
  sha256: '2aa269b785eeb53a82983a20501ddf7c1d9c48e33ab63a41391ac6c9f7fb6987',
};

export async function hasModel(model, dir = MODEL_DIR) {
  const info = await stat(path.join(dir, model.file)).catch(() => null);
  return info?.size === model.size;
}

// Returns the model's path, downloading it first if needed.
export async function ensureModel(model, { dir = MODEL_DIR, signal, onProgress = () => {}, fetch = globalThis.fetch } = {}) {
  const target = path.join(dir, model.file);
  if (await hasModel(model, dir)) return target;

  await mkdir(dir, { recursive: true });
  const part = `${target}.part`;
  const hash = createHash('sha256');
  let received = 0;
  try {
    const res = await fetch(model.url, { signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    await pipeline(
      Readable.fromWeb(res.body),
      async function* (chunks) {
        for await (const chunk of chunks) {
          hash.update(chunk);
          received += chunk.length;
          onProgress(Math.min(100, Math.floor((received / model.size) * 100)));
          yield chunk;
        }
      },
      createWriteStream(part),
      { signal },
    );
    if (received !== model.size || hash.digest('hex') !== model.sha256) throw new Error('checksum mismatch');
    await rename(part, target);
    return target;
  } catch (err) {
    await rm(part, { force: true });
    if (signal?.aborted) throw err;
    throw new UserError('The speech model didn’t download. Check your internet connection and try again.', { cause: err });
  }
}
