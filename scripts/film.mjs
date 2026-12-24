// Film him: the page's own scene, one exact frame at a time, with a list of every sound it made.
//
//   node scripts/film.mjs <url> <folder> [--stills 1,4.5,9] [--from 0 --to 5] [--size 1280x720]
//     [--scale 1.5] [--seed 7]
//
// Time in the page is ours, and so is chance: the same second is the same picture on every run. Without
// --stills it saves every frame as 00000.jpg and so on, at 24 a second, or just those of --from to --to, so
// that a long film can share the browser with others. sounds.json says what to mix.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { launch } from "./browser.mjs";
import { script } from "./film-script.mjs";

const argv = process.argv.slice(2);
/** @param {string} name @param {string} other */
const option = (name, other) => {
  const at = argv.indexOf(name);
  return at < 0 ? other : argv.splice(at, 2)[1];
};
const stills = option("--stills", "").split(",").filter(Boolean).map(Number),
  [width, height] = option("--size", "1280x720").split("x").map(Number),
  from = Number(option("--from", "0")),
  to = Number(option("--to", String(script.duration))),
  scale = Number(option("--scale", "1")),
  seed = Number(option("--seed", String(script.seed)));
const [url, folder] = argv;
if (!url || !folder) throw new Error("Usage: node scripts/film.mjs <url> <folder> [--stills 1,2] [--size WxH]");
await mkdir(folder, { recursive: true });

/** Runs in the page before anything else does. @param {number} seed */
function takeOver(seed) {
  const w = /** @type {any} */ (window);
  let now = 0,
    state = seed >>> 0;
  /** @type {Map<number, FrameRequestCallback>} */
  let waiting = new Map();
  let ids = 0;
  performance.now = () => now;
  Math.random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  window.requestAnimationFrame = (fn) => (waiting.set(++ids, fn), ids);
  window.cancelAnimationFrame = (id) => void waiting.delete(id);
  // Skipped frames still think, but don't draw.
  let draw = true;
  const gl = WebGL2RenderingContext.prototype;
  for (const name of /** @type {const} */ (["drawElements", "drawArrays", "drawElementsInstanced"])) {
    const real = /** @type {any} */ (gl[name]);
    /** @type {any} */ (gl)[name] = function (/** @type {any[]} */ ...args) {
      if (draw) real.apply(this, args);
    };
  }
  // Every sound: which file, when, how fast and how loud.
  /** @type {object[]} */
  const sounds = [];
  const names = new WeakMap(),
    gains = new WeakMap(),
    { fetch: get } = window,
    { decodeAudioData } = BaseAudioContext.prototype,
    { connect } = AudioNode.prototype,
    { start } = AudioBufferSourceNode.prototype;
  window.fetch = async (...args) => {
    const response = await get(...args),
      { arrayBuffer } = response;
    response.arrayBuffer = async () => {
      const data = await arrayBuffer.call(response);
      names.set(data, new URL(response.url).pathname);
      return data;
    };
    return response;
  };
  BaseAudioContext.prototype.decodeAudioData = async function (data, ...rest) {
    const name = names.get(data),
      buffer = await decodeAudioData.call(this, data, ...rest);
    names.set(buffer, name);
    return buffer;
  };
  AudioNode.prototype.connect = /** @type {any} */ (
    function (/** @type {AudioNode} */ to, /** @type {any[]} */ ...rest) {
      // @ts-expect-error: any node
      if (to instanceof GainNode) gains.set(this, to);
      // @ts-expect-error: any node
      return connect.call(this, to, ...rest);
    }
  );
  AudioBufferSourceNode.prototype.start = function (...args) {
    const file = this.buffer && names.get(this.buffer);
    if (file)
      sounds.push({ at: now / 1000, file, rate: this.playbackRate.value, gain: gains.get(this)?.gain.value ?? 1 });
    return start.apply(this, args);
  };
  w.film = {
    sounds,
    /** What loads first differs from run to run, and some of it rolls the dice. */
    begin() {
      state = seed >>> 0;
    },
    /** @param {number} ms @param {boolean} seen */
    step(ms, seen) {
      now = ms;
      draw = seen;
      const due = [...waiting.values()];
      waiting = new Map();
      for (const fn of due) fn(ms);
    },
  };
}

const browser = await launch();
try {
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: scale,
    // Its requests would slip past the made-up total below.
    serviceWorkers: "block",
  });
  page.setDefaultTimeout(120_000);
  page.on("pageerror", (err) => console.error("page error:", err.message));
  page.on("console", (m) => m.type() === "error" && console.error("console error:", m.text()));
  // Nobody's worry was eaten: the real total stays as it is.
  await page.route("**/api/count", (route) => route.fulfill({ json: { total: 14 } }));
  await page.addInitScript(takeOver, seed);
  await page.goto(url);
  // The page may wait for a frame while it loads.
  const loaded = () => {
    /** @type {any} */ (window).film.step(0, true);
    return /** @type {HTMLElement} */ (document.querySelector("#loading")).hidden;
  };
  await page.waitForFunction(loaded, null, { polling: 100 });
  await page.waitForLoadState("networkidle");
  await page.addStyleTag({ content: script.css });
  await page.evaluate(script.setUp);
  await page.evaluate(() => /** @type {any} */ (window).film.begin());

  const { fps, duration } = script,
    frames = Math.round(fps * Math.min(duration, to)),
    first = Math.round(fps * from),
    wanted = new Set(stills.map((s) => Math.round(s * fps))),
    cues = [...script.cues];
  const began = Date.now();
  let drawn = 0;
  // A second before the first frame, for the picture to settle.
  for (let f = -fps; f < frames; f++) {
    for (; cues.length && cues[0][0] * fps <= f; cues.shift()) await page.evaluate(cues[0][1]);
    // The picture builds on the frames before it.
    const seen = [...Array(14).keys()].some((n) => (wanted.size ? wanted.has(f + n) : f + n >= first));
    await page.evaluate(
      ([t, seen]) => {
        const w = /** @type {any} */ (window);
        w.film.step((t + 2) * 1000, seen);
        w.titles(t);
      },
      /** @type {[number, boolean]} */ ([f / fps, seen]),
    );
    if (seen) drawn++;
    if (f < first || (wanted.size && !wanted.has(f))) continue;
    const name = wanted.size ? `still-${(f / fps).toFixed(2).padStart(5, "0")}` : String(f).padStart(5, "0");
    await page.screenshot({ path: path.join(folder, `${name}.jpg`), type: "jpeg", quality: 95 });
    if (f % fps === 0) console.log(`${(f / fps).toFixed(0)}s, ${((Date.now() - began) / drawn).toFixed(0)} ms a frame`);
    if (wanted.size && f === Math.max(...wanted)) break;
  }
  const sounds = await page.evaluate(() => /** @type {any} */ (window).film.sounds);
  await writeFile(
    path.join(folder, `sounds-${String(first).padStart(5, "0")}.json`),
    JSON.stringify(
      sounds.map((/** @type {{at: number}} */ s) => ({ ...s, at: s.at - 2 })),
      null,
      1,
    ),
  );
} finally {
  await browser.close();
}
