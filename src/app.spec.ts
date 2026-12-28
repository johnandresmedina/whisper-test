import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile } from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { AppModule } from "./app.module.js";
import { APP_OPTIONS, configureApp } from "./app.setup.js";
import { UserError } from "./common/user-error.js";
import type { SpeechModel } from "./models/model-catalog.js";
import { ModelsService } from "./models/models.service.js";
import { TEMP_ROOT } from "./transcription/transcription.service.js";
import type { TranscriptionEvent } from "./transcription/transcription.types.js";
import { WhisperService } from "./transcription/whisper.service.js";

async function start(
  t: TestContext,
  transcribe: WhisperService["transcribe"] = async () => ({
    language: null,
    segments: [],
  }),
) {
  const tempRoot = await mkdtemp(path.join(tmpdir(), "server-test-"));
  const testing = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ModelsService)
    .useValue({
      ensure: async (m: SpeechModel) => m.file,
      has: async () => true,
    })
    .overrideProvider(WhisperService)
    .useValue({ transcribe })
    .overrideProvider(TEMP_ROOT)
    .useValue(tempRoot)
    .compile();
  const app = testing.createNestApplication<NestExpressApplication>({
    ...APP_OPTIONS,
    logger: false,
  });
  configureApp(app);
  await app.listen(0, "127.0.0.1");
  t.after(() => {
    app.getHttpServer().closeAllConnections();
    return app.close();
  });
  const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
  const post = (init: RequestInit = {}, query = "language=en&quality=fast") =>
    fetch(`${base}/api/transcribe?${query}`, {
      method: "POST",
      body: "audio",
      ...init,
    });
  return { base, post, tempRoot };
}
const lastEvent = async (res: Response) =>
  JSON.parse(
    (await res.text()).trim().split("\n").at(-1) ?? "",
  ) as TranscriptionEvent;
const lastError = async (res: Response) => {
  const event = await lastEvent(res);
  assert.equal(event.type, "error");
  return event.type === "error" ? event.message : "";
};
async function until(check: () => boolean | Promise<boolean>) {
  for (let i = 0; i < 100; i++) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.fail("timed out");
}

test("passes the upload through and removes it afterwards", async (t) => {
  let seen;
  const { post, tempRoot } = await start(t, async ({ input }) => {
    seen = await readFile(input, "utf8");
    return { language: "English", segments: [] };
  });
  const res = await post();
  assert.equal(res.status, 200);
  assert.deepEqual(await lastEvent(res), {
    type: "result",
    language: "English",
    segments: [],
  });
  assert.equal(seen, "audio");
  assert.deepEqual(await readdir(tempRoot), []);
});

test("JSON and form uploads are treated as plain files", async (t) => {
  let seen;
  const { post } = await start(t, async ({ input }) => {
    seen = await readFile(input, "utf8");
    return { language: null, segments: [] };
  });
  await lastEvent(
    await post({
      body: '{"a":1}',
      headers: { "content-type": "application/json" },
    }),
  );
  assert.equal(seen, '{"a":1}');
});

test("shows friendly errors and hides internal ones", async (t) => {
  const errors = [new UserError("No audio."), new Error("secret path")];
  const { post, tempRoot } = await start(t, async () => {
    throw errors.shift() ?? new Error("called too often");
  });
  assert.equal(await lastError(await post()), "No audio.");
  assert.doesNotMatch(await lastError(await post()), /secret/);
  assert.deepEqual(await readdir(tempRoot), []);
});

test("one at a time, and cancelling frees it up", async (t) => {
  let running = false;
  const { post, tempRoot } = await start(
    t,
    ({ signal }) =>
      new Promise((_, reject) => {
        running = true;
        signal?.addEventListener("abort", () => reject(new Error("cancelled")));
      }),
  );
  const begin = async () => {
    running = false;
    const cancel = new AbortController();
    post({ signal: cancel.signal })
      .then((r) => r.text())
      .catch(() => {});
    await until(() => running);
    return cancel;
  };
  const first = await begin();
  const second = await post();
  assert.equal(second.status, 409);
  assert.match(
    ((await second.json()) as { message: string }).message,
    /Another transcription is running/,
  );
  first.abort();
  await until(async () => (await readdir(tempRoot)).length === 0);
  (await begin()).abort();
});

test("serves the page and its options", async (t) => {
  const { base } = await start(t);
  const page = await fetch(base);
  assert.match(await page.text(), /<title>Transcriber<\/title>/);
  assert.equal(page.headers.get("cache-control"), "no-store");
  assert.match(
    page.headers.get("content-security-policy") ?? "",
    /default-src 'self'/,
  );
  const options = (await (await fetch(`${base}/api/options`)).json()) as {
    languages: string[][];
    qualities: { id: string }[];
  };
  assert.deepEqual(options.languages[0], ["auto", "Detect automatically"]);
  assert.deepEqual(
    options.qualities.map((q) => q.id),
    ["fast", "balanced", "best"],
  );
});

test("rejects other sites, unknown options and unknown paths", async (t) => {
  const { base, post } = await start(t);
  assert.equal(
    (await post({ headers: { origin: "https://evil.example" } })).status,
    403,
  );
  for (const query of [
    "language=xx&quality=fast",
    "language=en&quality=toString",
    "",
  ]) {
    const res = await post({}, query);
    assert.equal(res.status, 400);
    assert.match(
      ((await res.json()) as { message: string }).message,
      /Choose a language and quality/,
    );
  }
  assert.equal((await fetch(`${base}/package.json`)).status, 404);
  const status = await new Promise((resolve) => {
    http.get(base, { headers: { host: "evil.example" } }, (res) => {
      res.resume();
      resolve(res.statusCode);
    });
  });
  assert.equal(status, 403);
});
