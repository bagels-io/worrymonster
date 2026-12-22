import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// The route waits for a real request before reading; there is none here.
vi.mock("next/server", () => ({ connection: async () => {} }));

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "worries-"));
  vi.stubEnv("DATA_DIR", dir);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

/** The API as a freshly started server would have it. */
async function serve() {
  vi.resetModules();
  delete (globalThis as { __db?: unknown }).__db;
  const { GET, POST } = await import("@/app/api/count/route");
  return {
    get: () => GET(),
    post: (headers: Record<string, string> = {}) =>
      POST(new Request("http://localhost/api/count", { method: "POST", headers })),
  };
}

it("adds up worries from everyone and survives a restart", async () => {
  const first = await serve();
  const res = await first.get();
  expect(res.headers.get("cache-control")).toBe("no-store");
  expect(await res.json()).toEqual({ total: 0 });
  await Promise.all(Array.from({ length: 15 }, (_, i) => first.post({ "cf-connecting-ip": `10.0.0.${i}` })));
  expect(await (await (await serve()).get()).json()).toEqual({ total: 15 });
});

it("limits one visitor and refuses other sites", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: 0 });
  const api = await serve();
  for (let i = 0; i < 25; i++) await api.post();
  expect(await (await api.get()).json()).toEqual({ total: 20 });
  expect((await api.post({ "sec-fetch-site": "cross-site" })).status).toBe(403);
  vi.setSystemTime(60_000);
  expect(await (await api.post()).json()).toEqual({ total: 21 });
});

it("carries on from the total kept before the database, and leaves that file alone", async () => {
  const file = path.join(dir, "total.json");
  writeFileSync(file, '{"total":41}');
  const api = await serve();
  expect(await (await api.post()).json()).toEqual({ total: 42 });
  expect(await (await (await serve()).get()).json()).toEqual({ total: 42 });
  expect(readFileSync(file, "utf8")).toBe('{"total":41}');
});

it("never starts again from zero over a damaged total", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const file = path.join(dir, "total.json");
  writeFileSync(file, "oops");
  const api = await serve();
  expect((await api.post()).status).toBe(500);
  expect((await api.get()).status).toBe(500);
  writeFileSync(file, '{"total":7}');
  expect(await (await api.get()).json()).toEqual({ total: 7 });
});
