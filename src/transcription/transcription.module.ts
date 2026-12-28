import { tmpdir } from "node:os";
import { Module } from "@nestjs/common";
import { ModelsModule } from "../models/models.module.js";
import { TranscriptionController } from "./transcription.controller.js";
import { TEMP_ROOT, TranscriptionService } from "./transcription.service.js";
import { WhisperService } from "./whisper.service.js";

@Module({
  imports: [ModelsModule],
  controllers: [TranscriptionController],
  providers: [
    TranscriptionService,
    WhisperService,
    { provide: TEMP_ROOT, useFactory: tmpdir },
  ],
})
class TranscriptionModule {}

export { TranscriptionModule };
