import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { takeTurn } from "../../scripts/browser-lock.mjs";

const hasFlock = (() => {
  try {
    execFileSync("flock", ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

let dir: string, file: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "browser-lock-"));
  file = path.join(dir, "lock");
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** Another process that takes its turn and keeps it until it is killed. */
async function holder() {
  const script = path.resolve("scripts/browser-lock.mjs");
  const code = `const { takeTurn } = await import(${JSON.stringify(script)});
    await takeTurn({ file: ${JSON.stringify(file)} }); console.log("held"); setInterval(() => {}, 1000);`;
  const child = spawn(process.execPath, ["--input-type=module", "-e", code], { stdio: ["ignore", "pipe", "inherit"] });
  await once(child.stdout, "data");
  return child;
}

describe.skipIf(!hasFlock)("browser runs take turns", () => {
  test("the next waits, says so, and goes when the first is killed", async () => {
    const first = await holder();
    const lines: string[] = [];
    let mine = false;
    const turn = takeTurn({ file, log: (line) => lines.push(line) }).then((release) => ((mine = true), release));
    await expect.poll(() => lines.length, { timeout: 4000 }).toBe(1);
    expect(lines[0]).toContain("Waiting my turn");
    expect(mine).toBe(false);
    first.kill("SIGKILL");
    (await turn)();
    expect(lines[1]).toContain("My turn");
  });

  test("gives up waiting in the end", async () => {
    const first = await holder();
    const lines: string[] = [];
    await takeTurn({ file, giveUpMs: 1500, log: (line) => lines.push(line) });
    expect(lines.at(-1)).toContain("going ahead anyway");
    first.kill("SIGKILL");
  });
});

test("runs without the lock where its folder is missing", async () => {
  (await takeTurn({ file: path.join(dir, "nowhere", "lock") }))();
});
