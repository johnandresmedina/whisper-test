import { Module } from "@nestjs/common";
import { TranscriptionModule } from "./transcription/transcription.module.js";

@Module({ imports: [TranscriptionModule] })
class AppModule {}

export { AppModule };
