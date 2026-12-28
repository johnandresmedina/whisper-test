# Transcriber

Turns audio, video or a mic recording into text on your Mac, using Whisper models through whisper.cpp.

    brew install whisper-cpp ffmpeg
    nvm use
    pnpm install
    pnpm start

Then open http://localhost:4173. Press Ctrl+C in Terminal to stop it.

- The first run at each quality downloads its model (Fast 148 MB, Balanced 574 MB, Best 1.1 GB) to `~/.cache/whisper-transcriber`. After that it works offline.
- Audio is never sent anywhere. The temporary copy is deleted after each transcription.
- `pnpm test` runs the unit tests, `pnpm test:e2e` tests the whole app over HTTP, `pnpm test:watch` reruns them as you edit, and `pnpm test:cov` shows what the unit tests cover. `PORT=5000 pnpm start` uses another port.

## Code

The server is a NestJS app in `src/`; the page is plain HTML, CSS and JavaScript in `public/`.

- `src/models`: which speech models exist, and downloading them.
- `src/transcription`: the API routes, running one job at a time, and calling ffmpeg and whisper.cpp.
- `src/common`: blocking requests from other websites, and errors written for the person using the app.

`pnpm start:dev` restarts the server when a file in `src/` changes. `pnpm build` then `pnpm start:prod` runs the built app without the Nest CLI.

`pnpm lint` checks the code with oxlint and `pnpm format` tidies it. Exports go together at the end of each file; `pnpm lint` reports any that don't.

Run `pnpm check` before committing: it runs lint, the formatting check, the type check, the build and the tests, and stops at the first problem.

`AGENTS.md` and `.claude/skills` guide coding agents. Update the NestJS skills with `npx @nestjs/skills add --agent claude`.
