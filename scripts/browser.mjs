// The way to start a browser on this project: like chromium.launch, but it waits its turn first and
// gives it up when the browser closes. From a script anywhere on this machine:
//   import { launch } from "<worktree>/scripts/browser.mjs";
//   const browser = await launch();
import { chromium } from "@playwright/test";
import { takeTurn } from "./browser-lock.mjs";

// Lets Chrome draw the 3D scene without a graphics card.
export const args = ["--enable-unsafe-swiftshader"];

/** Several browsers open in one script share one turn. @type {Promise<() => void> | undefined} */
let turn;
let open = 0;

/** @param {import("@playwright/test").LaunchOptions} [options] */
export async function launch(options = {}) {
  open++;
  const done = async () => {
    if (--open) return;
    const ending = turn;
    turn = undefined;
    (await ending)?.();
  };
  try {
    await (turn ??= takeTurn());
    const browser = await chromium.launch({ ...options, args: [...args, ...(options.args ?? [])] });
    browser.once("disconnected", done);
    return browser;
  } catch (err) {
    await done();
    throw err;
  }
}
