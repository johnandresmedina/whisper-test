# Transcriber

Turns audio, video or a mic recording into text on your Mac, using Whisper models through whisper.cpp.

    brew install whisper-cpp ffmpeg
    nvm use
    pnpm install
    pnpm start

Then open http://localhost:4173. Press Ctrl+C in Terminal to stop it.

- The first run at each quality downloads its model (Fast 148 MB, Balanced 574 MB, Best 1.1 GB) to `~/.cache/whisper-transcriber`. After that it works offline.
- Audio is never sent anywhere. The temporary copy is deleted after each transcription.
- `pnpm test` runs the tests. `PORT=5000 pnpm start` uses another port.

## Code

The server is a NestJS app in `src/`; the page is plain HTML, CSS and JavaScript in `public/`.

- `src/models`: which speech models exist, and downloading them.
- `src/transcription`: the API routes, running one job at a time, and calling ffmpeg and whisper.cpp.
- `src/common`: blocking requests from other websites, and errors written for the person using the app.

`pnpm dev` restarts the server when a file in `src/` changes.

`pnpm lint` checks the code and `pnpm format` tidies it. Exports go together at the end of each file; `pnpm lint` reports any that don't.

Run `pnpm check` before committing: it runs lint, the formatting check, the build and the tests, and stops at the first problem.
