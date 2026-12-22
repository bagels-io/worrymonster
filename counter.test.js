import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createCounter } from "./counter.js";

async function serve(t, file, options) {
  const server = createServer(createCounter(file, options));
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  t.after(() => server.close());
  return (method = "GET", headers = {}) =>
    fetch("http://127.0.0.1:" + server.address().port, { method, headers });
}
function tempFile(t) {
  const dir = mkdtempSync(join(tmpdir(), "worries-"));
  t.after(() => rmSync(dir, { recursive: true }));
  return join(dir, "data", "total.json");
}

test("adds up worries from everyone and survives a restart", async (t) => {
  const file = tempFile(t);
  const first = await serve(t, file);
  assert.deepEqual(await (await first()).json(), { total: 0 });
  await Promise.all(
    Array.from({ length: 15 }, (_, i) =>
      first("POST", { "cf-connecting-ip": "10.0.0." + i }),
    ),
  );
  const second = await serve(t, file);
  assert.deepEqual(await (await second()).json(), { total: 15 });
});

test("limits one visitor and refuses other sites", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 0 });
  const call = await serve(t, tempFile(t), { perMinute: 2 });
  for (let i = 0; i < 5; i++) await call("POST");
  assert.deepEqual(await (await call()).json(), { total: 2 });
  const res = await call("POST", { "sec-fetch-site": "cross-site" });
  assert.equal(res.status, 403);
});

test("never overwrites a damaged total", async (t) => {
  t.mock.method(console, "error", () => {});
  const file = tempFile(t);
  const call = await serve(t, file);
  await call("POST");
  writeFileSync(file, "oops");
  assert.equal((await call("POST")).status, 500);
  assert.equal(readFileSync(file, "utf8"), "oops");
});
