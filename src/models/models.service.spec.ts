import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { ModelsService } from "./models.service.js";

const body = "pretend model";
const model = {
  file: "m.bin",
  url: "https://example.test/m",
  size: body.length,
  sha256: createHash("sha256").update(body).digest("hex"),
};
const tempDir = () => mkdtemp(path.join(tmpdir(), "models-test-"));

test("downloads once, then reuses the file", async (t) => {
  const models = new ModelsService(await tempDir());
  const fetch = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(body),
  );
  const file = await models.ensure(model);
  await models.ensure(model);
  assert.equal(await readFile(file, "utf8"), body);
  assert.equal(fetch.mock.callCount(), 1);
});

const failures: [string, () => Response][] = [
  ["a truncated download", () => new Response("pretend")],
  ["wrong contents", () => new Response("pretend modem")],
  ["a server error", () => new Response("no", { status: 503 })],
];
for (const [name, respond] of failures) {
  test(`${name} leaves nothing behind`, async (t) => {
    const dir = await tempDir();
    t.mock.method(globalThis, "fetch", async () => respond());
    await assert.rejects(
      new ModelsService(dir).ensure(model),
      /didn’t download/,
    );
    assert.deepEqual(await readdir(dir), []);
  });
}
