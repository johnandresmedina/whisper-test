# Transcriber

Turns audio, video or a mic recording into text on your Mac, using Whisper models through whisper.cpp.

    brew install whisper-cpp ffmpeg
    nvm use
    pnpm start

Then open http://localhost:4173. Press Ctrl+C in Terminal to stop it.

- The first run at each quality downloads its model (Fast 148 MB, Balanced 574 MB, Best 1.1 GB) to `~/.cache/whisper-transcriber`. After that it works offline.
- Audio is never sent anywhere. The temporary copy is deleted after each transcription.
- `pnpm test` runs the tests. `PORT=5000 pnpm start` uses another port.
