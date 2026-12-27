# Whisper Transcriber Implementation Plan

**Goal:** A local web page that turns audio/video files or mic recordings into an editable, timestamped transcript.

**Architecture:** A Node HTTP server on 127.0.0.1 streams the upload to a temp file, runs ffmpeg then `whisper-cli`, and streams progress back as one JSON object per line. The page is plain HTML/CSS/JS.

**Tech Stack:** Node 24 (no npm packages), whisper.cpp, ffmpeg, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-28-whisper-transcriber-design.md`

**Execution:** inline, in this session. Not a git repo, so no commit steps.

## Global Constraints
- Listen on 127.0.0.1 only; reject requests whose Host or Origin is not local.
- Delete uploads and converted audio after every run, including failures.
- One transcription at a time.
- Models live in `~/.cache/whisper-transcriber`, outside the project.

## Review Focus
1. A file with no audio, or not media at all: a plain message, not a stack trace.
2. Silence: "No speech found", not invented words.
3. An interrupted model download: never left looking like a complete model.
4. Closing the page or cancelling mid-run: processes stop and the next run works.
5. A format the browser can't play: transcript still works, playback says it is unavailable.

## Task 1: Export formats
Files: `public/format.js`, `test/format.test.js`
- `clock(ms)` gives `0:06`, `1:01:01`; `toTxt(segments)`; `toSrt(segments)` with `HH:MM:SS,mmm`.
- Segments are `{ start: ms, end: ms, text }`. Blank segments are skipped and SRT numbering stays continuous.

## Task 2: Models
Files: `lib/models.js`, `test/models.test.js`
- `QUALITIES`: fast = `ggml-base.bin`, balanced = `ggml-large-v3-turbo-q5_0.bin`, best = `ggml-large-v3-q5_0.bin`.
- `ensureModel(quality, { dir, signal, onProgress, fetch })` returns the path. Downloads to `.part`, checks the size, then renames.

## Task 3: Transcription
Files: `lib/transcribe.js`, `test/transcribe.test.js`
- `transcribe({ input, workDir, model, language, signal, onProgress })` returns `{ language, segments }`.
- `parseResult(json)` turns whisper JSON into segments. `UserError` marks messages safe to show.

## Task 4: Server
Files: `server.js`, `test/server.test.js`
- `GET /api/options`, `POST /api/transcribe?language=&quality=` (raw file body), and static files.

## Task 5: Page
Files: `public/index.html`, `public/style.css`, `public/app.js`, `README.md`
- Drop, choose or record; progress and cancel; editable lines; click a timestamp to play; copy, `.txt`, `.srt`.
- Verify in the browser with real speech.
