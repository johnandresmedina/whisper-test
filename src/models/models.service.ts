import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream } from "node:stream/web";
import { Inject, Injectable } from "@nestjs/common";
import { UserError } from "../common/user-error.js";
import type { SpeechModel } from "./model-catalog.js";

const MODEL_DIR = Symbol("MODEL_DIR");

interface EnsureOptions {
  signal?: AbortSignal;
  onProgress?: (percent: number) => void;
}

@Injectable()
class ModelsService {
  constructor(@Inject(MODEL_DIR) private readonly dir: string) {}

  async has(model: SpeechModel): Promise<boolean> {
    const info = await stat(path.join(this.dir, model.file)).catch(() => null);
    return info?.size === model.size;
  }

  // Returns the model's path, downloading it first if needed.
  async ensure(
    model: SpeechModel,
    { signal, onProgress = () => {} }: EnsureOptions = {},
  ): Promise<string> {
    const target = path.join(this.dir, model.file);
    if (await this.has(model)) return target;

    await mkdir(this.dir, { recursive: true });
    const part = `${target}.part`;
    const hash = createHash("sha256");
    let received = 0;
    try {
      const res = await fetch(model.url, { signal });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      await pipeline(
        Readable.fromWeb(res.body as ReadableStream),
        async function* (chunks: AsyncIterable<Buffer>) {
          for await (const chunk of chunks) {
            hash.update(chunk);
            received += chunk.length;
            onProgress(
              Math.min(100, Math.floor((received / model.size) * 100)),
            );
            yield chunk;
          }
        },
        createWriteStream(part),
        { signal },
      );
      if (received !== model.size || hash.digest("hex") !== model.sha256)
        throw new Error("checksum mismatch");
      await rename(part, target);
      return target;
    } catch (err) {
      await rm(part, { force: true });
      if (signal?.aborted) throw err;
      throw new UserError(
        "The speech model didn’t download. Check your internet connection and try again.",
        { cause: err },
      );
    }
  }
}

export { MODEL_DIR, ModelsService };
export type { EnsureOptions };
