import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { parseResult, readPeaks, WhisperService } from "./whisper.service.js";

const tempDir = () => mkdtemp(path.join(tmpdir(), "transcribe-test-"));

test("parses whisper output and drops blanks", () => {
  assert.deepEqual(
    parseResult({
      result: { language: "en" },
      transcription: [
        { offsets: { from: 0, to: 900 }, text: " Hello." },
        { offsets: { from: 900, to: 1200 }, text: " [BLANK_AUDIO]" },
      ],
    }),
    { language: "English", segments: [{ start: 0, end: 900, text: "Hello." }] },
  );
});

test("reads peaks and duration from the samples after the header", async () => {
  const file = path.join(await tempDir(), "a.wav");
  const header = Buffer.alloc(44, 0xff);
  header.write("data", 36);
  const samples = Buffer.alloc(3200);
  samples.writeInt16LE(-16000, 3198);
  await writeFile(file, Buffer.concat([header, samples]));
  assert.deepEqual(await readPeaks(file, 2), { duration: 100, peaks: [0, 1] });
});

test("a file that is not media gets a plain message", async () => {
  const workDir = await tempDir();
  const input = path.join(workDir, "upload");
  await writeFile(input, "just some notes");
  await assert.rejects(
    new WhisperService().transcribe({
      input,
      workDir,
      model: "",
      detector: "",
      language: "en",
    }),
    /No audio could be read/,
  );
});
