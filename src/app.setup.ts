import path from "node:path";
import type { NestApplicationOptions } from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { localOnly } from "./common/local-only.middleware.js";

// Uploads are streamed straight to disk, so Nest must not read request bodies itself.
const APP_OPTIONS: NestApplicationOptions = { bodyParser: false };

// Shared by main.ts and the tests, so both run the same app.
function configureApp(app: NestExpressApplication): void {
  app.disable("x-powered-by");
  app.use(localOnly);
  app.useStaticAssets(path.join(import.meta.dirname, "..", "public"));
  app.getHttpServer().requestTimeout = 0; // long recordings can take a while to upload
}

export { APP_OPTIONS, configureApp };
