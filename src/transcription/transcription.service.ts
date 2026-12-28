import { createWriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { ConflictException, Inject, Injectable, Logger } from "@nestjs/common";
import { UserError } from "../common/user-error.js";
import {
  QUALITIES,
  SPEECH_DETECTOR,
  type Quality,
} from "../models/model-catalog.js";
import { ModelsService } from "../models/models.service.js";
import type { TranscriptionEvent } from "./transcription.types.js";
import { WhisperService } from "./whisper.service.js";

const TEMP_ROOT = Symbol("TEMP_ROOT");

interface TranscriptionJob {
  upload: Readable;
  language: string;
  quality: Quality;
  signal: AbortSignal;
  send: (event: TranscriptionEvent) => void;
}

@Injectable()
class TranscriptionService {
  private readonly logger = new Logger(TranscriptionService.name);
  private busy = false;

  constructor(
    private readonly models: ModelsService,
    private readonly whisper: WhisperService,
    @Inject(TEMP_ROOT) private readonly tempRoot: string,
  ) {}

  // Runs one job at a time. Problems during a job are sent as an 'error' event, not thrown.
  async run({
    upload,
    language,
    quality,
    signal,
    send,
  }: TranscriptionJob): Promise<void> {
    if (this.busy) {
      throw new ConflictException(
        "Another transcription is running. Wait for it to finish, or cancel it.",
      );
    }
    this.busy = true;

    let last = "";
    const step = (stage: "download" | "listen") => (percent: number) => {
      if (last === stage + percent) return;
      last = stage + percent;
      send({ type: "progress", stage, percent });
    };

    let workDir: string | undefined;
    try {
      workDir = await mkdtemp(path.join(this.tempRoot, "transcriber-"));
      const input = path.join(workDir, "upload");
      await pipeline(upload, createWriteStream(input), { signal });

      const detector = await this.models.ensure(SPEECH_DETECTOR, { signal });
      const model = await this.models.ensure(QUALITIES[quality], {
        signal,
        onProgress: step("download"),
      });
      step("listen")(0);
      const result = await this.whisper.transcribe({
        input,
        workDir,
        model,
        detector,
        language,
        signal,
        onAudio: (audio) => send({ type: "audio", ...audio }),
        onProgress: step("listen"),
      });
      send({ type: "result", ...result });
    } catch (err) {
      if (signal.aborted) return;
      if (err instanceof UserError)
        return send({ type: "error", message: err.message });
      this.logger.error(err);
      send({
        type: "error",
        message:
          "The transcription stopped unexpectedly. Try again, or try a different quality.",
      });
    } finally {
      if (workDir) await rm(workDir, { recursive: true, force: true });
      this.busy = false;
    }
  }
}

export { TEMP_ROOT, TranscriptionService };
export type { TranscriptionJob };
