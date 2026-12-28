import { homedir } from "node:os";
import path from "node:path";
import { Module } from "@nestjs/common";
import { MODEL_DIR, ModelsService } from "./models.service.js";

@Module({
  providers: [
    {
      provide: MODEL_DIR,
      useValue: path.join(homedir(), ".cache", "whisper-transcriber"),
    },
    ModelsService,
  ],
  exports: [ModelsService],
})
class ModelsModule {}

export { ModelsModule };
