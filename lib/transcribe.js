import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { open, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { UserError } from './errors.js';

export const LANGUAGES = {
  auto: 'Detect automatically',
  ar: 'Arabic', zh: 'Chinese', nl: 'Dutch', en: 'English', fr: 'French', de: 'German',
  hi: 'Hindi', id: 'Indonesian', it: 'Italian', ja: 'Japanese', ko: 'Korean', mi: 'Māori',
  pl: 'Polish', pt: 'Portuguese', ru: 'Russian', es: 'Spanish', sv: 'Swedish', tl: 'Tagalog',
  ta: 'Tamil', th: 'Thai', tr: 'Turkish', uk: 'Ukrainian', ur: 'Urdu', vi: 'Vietnamese',
};

const BYTES_PER_MS = 32; // 16 kHz, mono, 16-bit
const env = { ...process.env, PATH: `${process.env.PATH}:/opt/homebrew/bin:/usr/local/bin` };

function run(command, args, { signal, onStderr = () => {} }) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env, signal, stdio: ['ignore', 'ignore', 'pipe'] });
    let log = '';
    let failure;
    child.stderr.setEncoding('utf8').on('data', (text) => {
      log = (log + text).slice(-4000);
      onStderr(text);
    });
    child.on('error', (err) => {
      failure = err;
      if (err.code === 'ENOENT') {
        reject(new UserError(`${command} isn’t installed. In Terminal, run: brew install whisper-cpp ffmpeg`));
      }
    });
    // Settle on close, so files are no longer in use when the caller cleans up.
    child.on('close', (code) => {
      if (failure) reject(failure);
      else if (code === 0) resolve();
      else reject(new Error(`${command} exited with ${code}\n${log}`));
    });
  });
}

async function dataOffset(wav) {
  const file = await open(wav);
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(4096), 0, 4096, 0);
    const at = buffer.subarray(0, bytesRead).indexOf('data');
    return at < 0 ? 44 : at + 8;
  } finally {
    await file.close();
  }
}

// The loudest sample in each of `count` slices, scaled 0 to 1, for drawing the waveform.
export async function readPeaks(wav, count = 240) {
  const start = await dataOffset(wav);
  const samples = Math.max(0, Math.floor(((await stat(wav)).size - start) / 2));
  const peaks = new Array(count).fill(0);
  let index = 0;
  let odd = null;
  for await (let chunk of createReadStream(wav, { start })) {
    if (odd) chunk = Buffer.concat([odd, chunk]);
    const even = chunk.length - (chunk.length % 2);
    for (let i = 0; i < even; i += 2, index++) {
      const slot = Math.min(count - 1, Math.floor((index / samples) * count));
      const level = Math.abs(chunk.readInt16LE(i));
      if (level > peaks[slot]) peaks[slot] = level;
    }
    odd = even < chunk.length ? chunk.subarray(even) : null;
  }
  const loudest = Math.max(...peaks, 1);
  return { duration: samples * 2 / BYTES_PER_MS, peaks: peaks.map((p) => Number((p / loudest).toFixed(3))) };
}

export function parseResult(json) {
  const segments = (json.transcription ?? [])
    .map((s) => ({ start: s.offsets.from, end: s.offsets.to, text: s.text.trim() }))
    .filter((s) => s.text && s.text !== '[BLANK_AUDIO]');
  return { language: LANGUAGES[json.result?.language] ?? json.result?.language ?? null, segments };
}

export async function transcribe({ input, workDir, model, detector, language, signal, onAudio = () => {}, onProgress = () => {} }) {
  const wav = path.join(workDir, 'audio.wav');
  try {
    await run('ffmpeg', [
      '-nostdin', '-v', 'error', '-protocol_whitelist', 'file', '-i', input,
      '-map', '0:a:0', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav,
    ], { signal });
  } catch (err) {
    if (signal?.aborted || err instanceof UserError) throw err;
    throw new UserError('No audio could be read from that file. Try a different audio or video file.', { cause: err });
  }

  const audio = await readPeaks(wav);
  if (audio.duration < 200) throw new UserError('That recording is too short to transcribe.');
  onAudio(audio);

  const out = path.join(workDir, 'result');
  await run('whisper-cli', [
    '-m', model, '-f', wav, '-l', language, '-oj', '-of', out, '-pp',
    '--vad', '-vm', detector,
    // Without an example of punctuated text, short clips can come back as one unpunctuated line.
    '--prompt', 'Hello. Welcome, everyone.',
  ], {
    signal,
    onStderr(text) {
      const found = [...text.matchAll(/progress\s*=\s*(\d+)%/g)].at(-1);
      if (found) onProgress(Math.min(100, Number(found[1])));
    },
  });
  return parseResult(JSON.parse(await readFile(`${out}.json`, 'utf8')));
}
