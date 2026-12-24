// Browser runs take turns, across every worktree on this machine: the 3D scene is drawn in software
// here, and several at once use up all the CPU. The lock is one fixed file, held by a small `flock`
// child for as long as its stdin (a pipe from this process) stays open, so it frees itself however
// this process ends. On a machine without flock or the folder, nothing waits.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

export const LOCK_FILE = path.join(homedir(), "tools/state/worrymonster-browser.lock");
const GIVE_UP_MS = 20 * 60_000;
// Tells processes started by the holder (Playwright's workers, say) that it is already their turn.
const HELD = "WORRYMONSTER_BROWSER_TURN";

/**
 * Waits for this process's turn and returns a function that ends it. After `giveUpMs` it goes ahead
 * without the lock, so one stuck run never blocks the rest.
 * @param {{ file?: string, giveUpMs?: number, log?: (line: string) => void }} [options]
 * @returns {Promise<() => void>}
 */
export async function takeTurn({ file = LOCK_FILE, giveUpMs = GIVE_UP_MS, log = console.error } = {}) {
  if (process.env[HELD] === file || !existsSync(path.dirname(file))) return () => {};

  // Detached, so Ctrl+C reaches the browser run first and the lock goes last.
  const child = spawn("flock", ["-w", String(giveUpMs / 1000), file, "sh", "-c", "echo ready; exec cat >/dev/null"], {
    stdio: ["pipe", "pipe", "ignore"],
    detached: true,
  });
  child.stdin.on("error", () => {});
  const started = Date.now();
  let waited = false;
  const notice = setTimeout(() => {
    waited = true;
    log("Waiting my turn: another Worry Monster browser run is going. This can take minutes.");
  }, 1000);
  const got = await new Promise((resolve) => {
    child.once("error", () => resolve(false)); // no flock here
    child.once("exit", () => resolve(false)); // gave up, or the lock file can't be opened
    child.stdout.once("data", () => resolve(true));
  });
  clearTimeout(notice);
  const seconds = Math.round((Date.now() - started) / 1000);
  if (!got) {
    if (waited) log(`Still not my turn after ${seconds}s: going ahead anyway.`);
    return () => {};
  }
  if (waited) log(`My turn, after ${seconds}s.`);

  // Holding the lock mustn't keep this process alive.
  child.unref();
  /** @type {import("node:net").Socket} */ (child.stdin).unref();
  child.stdout.destroy();
  process.env[HELD] = file;
  return () => {
    if (process.env[HELD] === file) delete process.env[HELD];
    child.stdin.end();
  };
}
