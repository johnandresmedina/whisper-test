# Whisper transcriber: design

Status: approved in chat, 2026-12-28.

## Intent
A quick app that turns recordings into text using Whisper, running entirely on the user's Mac (M4, 16 GB). The specific use was not stated; transcribing files and mic recordings is the approved starting idea.

## Goals
- Drop in a common audio or video file, or record from the mic.
- Transcript with timestamps; click a line to hear that moment; edit text before exporting.
- Copy, download `.txt`, download `.srt`.
- Language: auto-detect or chosen. Quality: Fast, Balanced (default), Best.
- Each model downloads once, on first use. Works offline after that.

## Non-goals
Accounts, saved history, live captions, speaker labels.

## Anti-goals
Audio leaving the Mac. The server listens on 127.0.0.1 only, and uploads are deleted after transcription.

## Approaches
1. Python + `openai/whisper`: the original code, but most likely CPU-only here and needs a newer Python and PyTorch.
2. **Node + whisper.cpp (picked by the user):** same models converted, uses the Mac's GPU, lighter setup.

## Left to the builder
- Originally no npm dependencies. Later moved to NestJS and TypeScript at the user's request; the page stays plain HTML and tests still use Node's test runner.
- ffmpeg converts any input to 16 kHz mono WAV; `whisper-cli` transcribes it to JSON.
- Which model file backs each quality level.
- One transcription at a time.
