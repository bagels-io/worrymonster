// Makes the promo film out of the real page: a worry is written, he eats it, the total goes up, and the logo.
//
//   npm run build && PORT=3301 DATA_DIR=test-results/data npm start      (or any address below)
//   node art/film.mjs http://localhost:3301 film.mp4 [--wide] [--draft] [--total 52] [--frames <folder>]
//
// 1080x1920 for TikTok, or 1920x1080 with --wide. --draft is small and jerky, to check the timing.
// Every picture is drawn for its own moment, however long that takes: the page's clock is replaced by
// one that is moved along by hand, so the film comes out the same each time. The pictures are kept in
// --frames, and used again if they are there: empty it after changing anything he does.
//
// The time is laid out in beats of his theme (0.6 s). It opens in the theme's quiet middle, and the band
// comes back in as he gulps. The total shown is the one given, plus this worry; nothing is sent anywhere.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { launch } from "../scripts/browser.mjs";

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name) && !!argv.splice(argv.indexOf(name), 1);
const value = (name, otherwise) => (argv.includes(name) ? argv.splice(argv.indexOf(name), 2)[1] : otherwise);
const wide = flag("--wide"),
  draft = flag("--draft"),
  total = Number(value("--total", "52")),
  frames = value("--frames") ?? mkdtempSync(join(tmpdir(), "film-"));
const [url, out] = argv;
if (!url || !out) throw new Error("Usage: node art/film.mjs <url> <out.mp4> [--wide] [--draft] [--total n] [--frames dir]");

const beat = 0.6,
  length = 24 * beat,
  fps = draft ? 6 : 30,
  scale = draft ? 0.5 : 2,
  [W, H] = wide ? [960, 540] : [540, 960],
  audio = join(import.meta.dirname, "../public/audio"),
  // Where in his theme the film starts: 6 beats before the band comes back in at 57.6 s, less a hair for
  // the theme's own delay (see music.ts), so that the beats fall on the film's.
  from = 57.6 - 6 * beat + 0.035;

// The story, in seconds.
const gulp = 6 * beat,
  feed = gulp - 1.3,
  burp = feed + 3.7,
  counted = burp + 1,
  reading = burp + 1.3 + 0.97,
  logo = 19 * beat;
const worry = "tomorrow",
  line = "Mmm. A tomorrow worry. Tonight is for resting.";

// What the room's pulse listens to (pulse.ts): how loud the theme's low notes are, 100 times a second.
function lowNotes() {
  const rate = 4000,
    raw = execFileSync(
      "ffmpeg",
      ["-v", "error", "-ss", from, "-t", length, "-i", join(audio, "music-awake.mp3"),
        "-af", "lowpass=f=150", "-ac", 1, "-ar", rate, "-f", "f32le", "-"].map(String),
      { maxBuffer: 1e8 },
    ),
    wave = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + (raw.length & ~3)));
  return Array.from({ length: length * 100 }, (_, i) => {
    const part = wave.subarray(Math.max(0, i * 40 - 100), i * 40 + 60);
    return +Math.sqrt(part.reduce((sum, x) => sum + x * x, 0) / part.length).toFixed(4);
  });
}

// Runs in the page before anything else.
function takeClock(low) {
  const real = performance.now.bind(performance),
    realFrame = requestAnimationFrame.bind(window);
  let now = null,
    zero = 0,
    queue = new Map(),
    id = 0;
  performance.now = () => now ?? real();
  const flush = (ms) => {
    const due = queue;
    queue = new Map();
    for (const call of due.values()) call(ms);
  };
  window.requestAnimationFrame = (call) => {
    queue.set(++id, call);
    if (now === null) realFrame(() => now === null && flush(real()));
    return id;
  };
  window.cancelAnimationFrame = (which) => queue.delete(which);
  // The same numbers every time.
  let seed = 7;
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  AnalyserNode.prototype.getFloatTimeDomainData = (wave) =>
    wave.fill(low[Math.floor((now === null ? -1 : now - zero) / 10)] ?? 0);
  Object.defineProperty(BaseAudioContext.prototype, "state", { get: () => "running" });
  // Animations in the stylesheet follow the same clock.
  const began = new WeakMap();
  function follow() {
    for (const a of document.getAnimations()) {
      if (!began.has(a)) {
        began.set(a, now - (window.film.taken ? 0 : +(a.currentTime ?? 0)));
        a.pause();
      }
      const at = now - began.get(a);
      if (at >= a.effect.getComputedTiming().endTime) a.finish();
      else a.currentTime = at;
    }
  }
  window.film = {
    taken: false,
    /** Film seconds. The first call stops the real clock; that moment becomes `at`. */
    tick(at, script) {
      if (now === null) {
        now = real();
        zero = now - at * 1000;
        follow();
        this.taken = true;
      }
      now = zero + at * 1000;
      follow();
      if (script) new Function(script)();
      flush(now);
      follow();
    },
  };
}

const read = (file, type) => `data:image/${type};base64,${readFileSync(join(import.meta.dirname, file), "base64")}`;
const name = (dir, i) => join(frames, dir, String(i).padStart(4, "0") + ".jpg");
const count = Math.round(length * fps);

async function shoot(browser) {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: scale, serviceWorkers: "block" });
  page.setDefaultTimeout(180_000);
  page.on("pageerror", (err) => console.error("page error:", err.message));
  await page.addInitScript(takeClock, lowNotes());
  let eaten = total;
  await page.route("**/api/count", (route) => {
    if (route.request().method() === "POST") eaten++;
    return route.fulfill({ json: { total: eaten } });
  });
  let full = false,
    hearts = false;
  // Whichever reply he picks, it is the one that goes with this worry.
  const replies = JSON.parse(readFileSync(join(import.meta.dirname, "../src/monster/replies.json"), "utf8"));
  await page.route("**/*.js", async (route) => {
    const response = await route.fetch();
    let body = await response.text();
    for (const other of replies)
      for (const written of [other, other.replaceAll("'", "\\'")]) body = body.replaceAll(written, line);
    // Being slow is no reason to draw him with less care (watchSpeed in main.ts).
    const slow = />\s*1\s*\/\s*38\b/,
      burps = /\["fountain",\s*"heart",[^\]]*\]/;
    if (slow.test(body)) full = true;
    if (burps.test(body)) hearts = true;
    // And always the burp of hearts.
    return route.fulfill({ response, body: body.replace(slow, ">1").replace(burps, '["heart"]') });
  });
  const said = String(replies.indexOf(line) + 1).padStart(2, "0");
  await page.route("**/audio/reply-*.mp3*", (route) => route.fulfill({ path: join(audio, `reply-${said}.mp3`) }));
  await page.goto(url);
  await page.locator("#loading").waitFor({ state: "hidden" });
  if (!full) throw new Error("Couldn't find where the page lowers its quality");
  if (!hearts) throw new Error("Couldn't find the list of burps");
  // Only what the story needs: the logo waits for the end.
  await page.addStyleTag({ content: "h1, #flags, #keep, #version, #hello, .hint { visibility: hidden !important }" });
  const session = await page.context().newCDPSession(page);
  const tick = (at, script) => page.evaluate(([at, script]) => window.film.tick(at, script), [at, script]);
  // He wakes up and says hello before it starts.
  await tick(-8);
  await tick(-7.9, `document.querySelector("#wake").click()`);
  for (let at = -7.8; at < -0.01; at += 0.1) await tick(at);
  const type = (text) =>
    `const t = document.querySelector("textarea"); t.value = ${JSON.stringify(text)}; t.dispatchEvent(new Event("input", { bubbles: true }))`;
  const script = [
    ...[...worry].map((_, i) => [0.35 + i * 0.15 + (i % 3) * 0.02, type(worry.slice(0, i + 1))]),
    [feed, `document.querySelector("#feed").click()`],
  ];
  mkdirSync(join(frames, "page"), { recursive: true });
  const started = Date.now();
  for (let i = 0; i < count; i++) {
    const at = i / fps;
    // Each on its own moment, not the frame's.
    while (script.length && script[0][0] <= at) await tick(...script.shift());
    await tick(at);
    const { data } = await session.send("Page.captureScreenshot", { format: "jpeg", quality: 96 });
    writeFileSync(name("page", i), Buffer.from(data, "base64"));
    if (i % 20 === 0) console.log(`${i} of ${count}, ${Math.round((Date.now() - started) / 1000)} s`);
  }
  const reply = await page.locator("#reply").textContent();
  if (reply !== line) throw new Error(`He said something else: ${reply}`);
  await page.close();
}

// Lays the camera moves, the words and the logo over the pictures. Runs in a page of its own.
function layOut({ gulp, feed, counted, reading, logo, length, wide }) {
  const $ = (s) => document.querySelector(s),
    clamp = (x) => Math.min(1, Math.max(0, x)),
    ease = (t, a, b) => clamp((t - a) / (b - a)) ** 2 * (3 - 2 * clamp((t - a) / (b - a))),
    // Arrives with a small overshoot, then settles.
    spring = (t, hz = 1.5, k = 6.5) => (t <= 0 ? 0 : 1 - Math.exp(-k * t) * Math.cos(2 * Math.PI * hz * t));
  const him = [0.5, 0.3],
    jar = wide ? [0.04, 0] : [0.06, 0.05];
  window.draw = (t) => {
    // A little closer for the gulp, but never so far that the jar is cut off, over to it for the total, then back.
    const near = 0.06 * ease(t, feed + 0.2, gulp) * (1 - ease(t, gulp + 0.5, gulp + 2)),
      total = ease(t, counted - 0.75, counted) * (1 - ease(t, counted + 0.55, reading)),
      thump = t > gulp ? 0.025 * Math.exp(-7 * (t - gulp)) * Math.cos(16 * (t - gulp)) : 0,
      zoom = 1 + near + thump + 0.55 * total + 0.04 * ease(t, reading, length),
      [x, y] = total > 0 ? jar : him;
    $("#page").style.transformOrigin = `${x * 100}% ${y * 100}%`;
    $("#page").style.transform = `scale(${zoom})`;
    const words = (el, from, to) => {
      const k = spring(t - from),
        gone = ease(t, to - 0.22, to);
      $(el).style.opacity = t < from ? 0 : clamp((t - from) / 0.12) * (1 - gone);
      $(el).style.transform = `translateY(${(1 - k) * 46 - gone * 16}px) scale(${0.86 + 0.14 * k})`;
    };
    // There from the first picture, which is the one shown before it plays.
    words("#ask", -1, feed + 0.1);
    words("#feed", feed + 0.2, gulp - 0.12);
    words("#less", counted, reading - 0.05);
    const end = ease(t, logo - 0.35, logo + 0.2);
    $("#shade").style.opacity = end;
    $("#page").style.filter = end ? `blur(${end * 5}px)` : "none";
    for (const [i, el] of ["#worry", "#monster"].entries()) {
      const age = t - logo - i * 0.15,
        k = spring(age, 1.6, 6);
      $(el).style.opacity = clamp(age / 0.1);
      $(el).style.transform = `translateY(${(1 - k) * -90}px) rotate(${(1 - k) * (i ? 5 : -5)}deg)`;
    }
    words("#yours", logo + 0.6, 99);
    words("#address", logo + 1.2, 99);
  };
}

async function cut(browser) {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: scale });
  const mark = read("logo.png", "png");
  // Asked for as a browser, Google sends the font as woff2.
  const font = await fetch("https://fonts.googleapis.com/css2?family=Fredoka:wght@600", {
    headers: { "user-agent": "Mozilla/5.0 Chrome/140" },
  }).then((r) => r.text());
  // The logo's two words, one above the other, as on the share card (card.mjs).
  await page.setContent(`<style>${font}
    body { margin: 0; overflow: hidden; background: #070d24; font: 600 44px/1.1 Fredoka; color: #fff1cf; text-align: center }
    #page, #shade { position: absolute; inset: 0; width: 100%; height: 100% }
    #shade { background: radial-gradient(#0b1236a0, #050920e8) }
    p { position: absolute; left: 0; right: 0; margin: 0; text-shadow: 0 2px 3px #0a0618, 0 4px 18px #0a0618, 0 0 50px #0a0618 }
    #ask, #feed { top: ${wide ? 40 : 128}px; font-size: ${wide ? 54 : 62}px }
    #less { ${wide ? "top: 150px; left: 90px; right: auto" : "top: 215px; left: 44px; right: auto"}; font-size: ${wide ? 54 : 60}px; color: #ffda84 }
    #logo { position: absolute; container-type: inline-size; filter: drop-shadow(0 8px 14px #0009);
      ${wide ? "width: 400px; left: 280px; top: 40px" : "width: 440px; left: 50px; top: 235px"} }
    #logo div { position: absolute; inset: 0 }
    #logo img { position: absolute; width: 190cqw }
    #worry img { left: -3cqw; top: -14cqw;
      clip-path: polygon(0 0, 43.8% 0, 43.8% 40%, 44.6% 40%, 44.6% 47%, 44.1% 48%, 44.1% 100%, 0 100%) }
    #monster img { left: -85cqw; top: 25cqw;
      clip-path: polygon(43.9% 0, 100% 0, 100% 100%, 45% 100%, 45% 59%, 44.3% 58%, 44.3% 48%, 45.2% 47%, 45.2% 40%, 43.9% 39%) }
    #yours { top: ${wide ? 385 : 655}px; font-size: 46px }
    #address { top: ${wide ? 450 : 725}px; font-size: 32px; color: #ffda84 }
    </style><img id="page"><div id="shade"></div>
    <p id="ask">Got a worry?</p><p id="feed">Feed it to him.</p><p id="less">One less worry.</p>
    <div id="logo"><div id="worry"><img src="${mark}"></div><div id="monster"><img src="${mark}"></div></div>
    <p id="yours">Feed him yours.</p><p id="address">worrymonster.bagels.io</p>`);
  await page.evaluate(() => Promise.all([document.fonts.load("600 50px Fredoka"), ...[...document.querySelectorAll("#logo img")].map((i) => i.decode())]));
  await page.evaluate(layOut, { gulp, feed, counted, reading, logo, length, wide });
  mkdirSync(join(frames, "cut"), { recursive: true });
  for (let i = 0; i < count; i++) {
    const picture = `data:image/jpeg;base64,${readFileSync(name("page", i), "base64")}`;
    await page.evaluate(
      async ([src, t]) => {
        const img = document.querySelector("#page");
        img.src = src;
        await img.decode();
        window.draw(t);
      },
      [picture, i / fps],
    );
    await page.screenshot({ path: name("cut", i), type: "jpeg", quality: 96 });
  }
  await page.close();
}

// The theme, holding its breath before the gulp and dropping under his voice, and everything he does.
function soundtrack() {
  const sounds = [
    ["crumple", feed + 0.3, 0.9],
    ["fx/whoosh", feed + 0.72, 0.5],
    ["gulp", gulp, 1.1],
    ["chew", feed + 1.4, 0.9],
    ["burp", burp, 1],
    ["sparkle", feed + 4.35, 0.5],
    ["fx/ting", counted, 0.6],
    ["reply-12", reading, 1.25],
    ["fx/shimmer", logo, 0.35],
  ];
  const ramp = (a, b) => `min(1,max(0,(t-${a})/${b - a}))`,
    hush = `(1-0.98*${ramp(gulp - 0.3, gulp - 0.2)}*(1-${ramp(gulp - 0.03, gulp + 0.02)}))`,
    under = `(1-0.5*${ramp(reading - 0.2, reading + 0.1)}*(1-${ramp(logo - 0.2, logo + 0.1)}))`;
  const inputs = [["-ss", from, "-t", length, "-i", join(audio, "music-awake.mp3")], ...sounds.map(([file]) => ["-i", join(audio, `${file}.mp3`)])];
  const mix = [
    `[1:a]aresample=48000,volume='0.5*${hush}*${under}':eval=frame,afade=t=in:d=0.08,afade=t=out:st=${length - 0.9}:d=0.9[a0]`,
    ...sounds.map(([, at, loud], i) => `[${i + 2}:a]aresample=48000,volume=${loud},adelay=${Math.round(at * 1000)}:all=1[a${i + 1}]`),
    `${[...sounds, 0].map((_, i) => `[a${i}]`).join("")}amix=inputs=${sounds.length + 1}:normalize=0:duration=first,loudnorm=I=-15:TP=-1.5:LRA=11,aresample=48000[a]`,
  ].join(";");
  const { status } = spawnSync(
    "ffmpeg",
    ["-y", "-v", "error", "-framerate", fps, "-i", join(frames, "cut", "%04d.jpg"), ...inputs.flat(),
      "-filter_complex", mix, "-map", "0:v", "-map", "[a]", "-t", length, "-c:v", "libx264", "-preset", "slow", "-crf", 17,
      "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
      "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out].map(String),
    { stdio: "inherit" },
  );
  if (status) throw new Error("ffmpeg failed");
}

// One browser for both, so it waits its turn only once.
const browser = await launch();
try {
  if (!existsSync(name("page", count - 1))) await shoot(browser);
  await cut(browser);
} finally {
  await browser.close();
}
soundtrack();
console.log("saved", out, "pictures in", frames);
