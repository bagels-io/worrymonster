// Screenshot the page, taking turns with every other browser run (see browser-lock.mjs).
//
//   node scripts/shot.mjs <url> <out.png> [width] [height] [steps and options, in any number]
//
// Steps run in the order given, before the final picture:
//   --click <selector>          --fill <selector> <text>     --press <key>
//   --wait <ms or selector>     --eval <javascript>          --shot <file.png>  (an extra picture)
// Options: --reduced (reduced motion), --scale <n> (default 1), --full (the whole page)
//
//   node scripts/shot.mjs http://localhost:3301 note.png 390 844 \
//     --click "#wake" --fill textarea "tomorrow" --shot before.png --click "#feed" --wait "#done"
//
// For anything more, write a script around launch() in browser.mjs.
import { launch } from "./browser.mjs";

/** @typedef {import("@playwright/test").Page} Page */
/** @type {Record<string, [number, (page: Page, a: string, b: string) => Promise<unknown>]>} */
const STEPS = {
  "--click": [1, (page, selector) => page.click(selector)],
  "--fill": [2, (page, selector, text) => page.fill(selector, text)],
  "--press": [1, (page, key) => page.keyboard.press(key)],
  "--wait": [1, (page, what) => (/^\d+$/.test(what) ? page.waitForTimeout(+what) : page.waitForSelector(what))],
  "--eval": [1, async (page, js) => console.log(await page.evaluate(js))],
  "--shot": [1, (page, path) => save(page, path)],
};

const positional = [];
/** @type {((page: Page) => Promise<unknown>)[]} */
const steps = [];
let reduced = false,
  scale = 1,
  fullPage = false;
const argv = process.argv.slice(2);
while (argv.length) {
  const arg = /** @type {string} */ (argv.shift());
  if (arg === "--reduced") reduced = true;
  else if (arg === "--full") fullPage = true;
  else if (arg === "--scale") scale = Number(argv.shift());
  else if (Object.hasOwn(STEPS, arg)) {
    const [count, run] = STEPS[arg];
    if (argv.length < count) fail(`${arg} needs ${count} value${count > 1 ? "s" : ""}`);
    const [a, b] = argv.splice(0, count);
    steps.push((page) => run(page, a, b));
  } else if (arg.startsWith("--")) fail(`Unknown option ${arg}`);
  else positional.push(arg);
}
const [url, out, width = "1280", height = "800"] = positional;
if (!url || !out) fail("Usage: node scripts/shot.mjs <url> <out.png> [width] [height] [steps]");
if (!(+width > 0 && +height > 0 && scale > 0)) fail("Width, height and scale must be numbers above 0");

/** @param {string} message @returns {never} */
function fail(message) {
  console.error(message);
  process.exit(1);
}

/** @param {Page} page @param {string} path */
async function save(page, path) {
  await page.screenshot({ path, fullPage });
  console.log("saved", path);
}

const browser = await launch();
try {
  const phone = +width < 700;
  const page = await browser.newPage({
    viewport: { width: +width, height: +height },
    deviceScaleFactor: scale,
    isMobile: phone,
    hasTouch: phone,
    reducedMotion: reduced ? "reduce" : "no-preference",
  });
  // Drawing in software is slow when the machine is busy.
  page.setDefaultTimeout(120_000);
  page.on("console", (m) => m.type() === "error" && console.error("console error:", m.text()));
  page.on("pageerror", (err) => console.error("page error:", err.message));
  await page.goto(url);
  // The splash, until his art has loaded. Pages without one carry straight on.
  await page.locator("#loading").waitFor({ state: "hidden" });
  for (const step of steps) await step(page);
  await save(page, out);
} finally {
  await browser.close();
}
