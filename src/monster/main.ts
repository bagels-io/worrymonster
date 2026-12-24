// The whole scene: importing this module starts it (see src/components/start-monster.tsx).
// It takes over the markup in src/app/page.tsx, so it only ever runs in the browser.
import { asset } from "@/lib/asset";
import * as T from "three";
import { makeBackdrop } from "./backdrop";
import { cueClock } from "./cues";
import { danger } from "./danger";
import { makeFoley } from "./foley";
import { makeFx } from "./fx";
import hellos from "./hellos.json";
import type { Prop } from "./idle";
import { lightRoom, setMood } from "./light";
import { real, studio } from "./look";
import { aboutFire, magicWord, secretKeys, showReply, shows as showNames, type Show } from "./magic";
import { makeMonster, type State } from "./monster";
import { approach, babble, clamp, mix, mouthTrack, smooth, wordTimes, type Track } from "./motion";
import { levels, makeMusic } from "./music";
import replies from "./replies.json";
import { cloudReady, roomEffects } from "./room";
import { makePipeline, grades } from "./pipeline";
import { makePaper } from "./paper";
import { makeEar } from "./pulse";
import { handAt, lifting, makeSheet, type Sheet, squeezing } from "./sheet";
import { makeShows, type Cue, type Point, type Stage } from "./shows";
import { makeSparks } from "./sparks";
import {
  breath,
  burpTime,
  bursts,
  chewPhase,
  flight,
  gulpTime,
  hush as breathHeld,
  hushed,
  meals,
  ripple,
  scrapTime,
  shuffleBag,
  throwTime,
  tickles,
  toJar,
  toss,
  visitor,
  type Burst,
  type Guest,
  type Meal,
  type Tickle,
} from "./surprises";
import { startOffline } from "@/lib/offline";
import { site } from "@/lib/site";
import { makeSynth } from "./synth";
import { setupVoice } from "./voice";

type Bonus = "visitor" | "hearts" | "notes" | null;
const sounds = ["crumple", "gulp", "chew", "burp", "giggle", "sparkle"] as const;
type Reply = `${"hello" | "reply"}-${string}`;
export type Sound = (typeof sounds)[number] | Reply;
type Paper = {
  mesh: T.Mesh<T.PlaneGeometry>;
  sheet: Sheet;
};

const pickTickle = shuffleBag(tickles),
  pickMeal = shuffleBag(meals),
  pickBurst = shuffleBag(bursts),
  pickShow = shuffleBag(showNames);
const pickBonus = shuffleBag<Bonus>(["visitor", "hearts", "notes", null, null, null, null]);
let tickle: Tickle = "squeak",
  meal: Meal = "bank",
  burst: Burst = "fountain",
  side = 1,
  bonus: Bonus = null,
  bonusTime = -10,
  // Plain worries since the last spicy one, and what is due after this one goes down.
  mild = 1,
  word: Show | null = null,
  treat: Show | null = null;
const pickReply = shuffleBag([...replies.keys()]);
const $ = <E extends Element = HTMLElement>(s: string) => document.querySelector<E>(s)!,
  app = $("#app"),
  note = $("#note"),
  input = $<HTMLTextAreaElement>("textarea"),
  pet = $<HTMLButtonElement>("#pet");
// next/font may rename the families, so read the names it gave them.
const font = (name: "fredoka" | "nunito") =>
  getComputedStyle(document.documentElement).getPropertyValue("--font-" + name);
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
let state: State = "sleep",
  n = 0,
  total: number | null = null,
  start = 0,
  jig = -10,
  paper: Paper | null = null,
  muted = false;
// This visitor's own count: he grows a little with each of their first ten.
try {
  n = Math.max(0, parseInt(localStorage.getItem("eaten") ?? "") || 0);
} catch {}
// Growing waits for the next visit, so his size never changes while they watch.
const grown = n;
const badge = $("#badge"),
  jar = $("#badge svg"),
  leftover = $<SVGSVGElement>("#leftover");
// The digits that change roll over. The old ones are only drawn (see .roll), so the text is the new count.
function showCount(text: string) {
  const count = $("#count"),
    was = count.textContent;
  if (text === was) return;
  if (!was || reduced.matches) {
    count.textContent = text;
    return;
  }
  let same = 0;
  while (text.length === was.length && text[same] === was[same]) same++;
  const roll = document.createElement("span"),
    digits = document.createElement("span");
  roll.className = "roll";
  digits.dataset.was = was.slice(same);
  digits.textContent = text.slice(same);
  roll.append(digits);
  count.replaceChildren(text.slice(0, same), roll);
}
// Everyone's total, so it only ever goes up. The worry itself is never sent.
function updateCount(value: number) {
  if (!Number.isSafeInteger(value)) return;
  total = Math.max(total ?? 0, value);
  showCount(total.toLocaleString("en-GB"));
  delete badge.dataset.waiting;
  try {
    localStorage.setItem("total", String(total));
  } catch {}
}
// Worries eaten with no internet, still to be added to everyone's total: only how many there were.
function owe(more: number) {
  try {
    const owed = Math.max(0, (parseInt(localStorage.getItem("owed") ?? "") || 0) + more);
    localStorage.setItem("owed", String(owed));
    return owed;
  } catch {
    return 0;
  }
}
async function syncCount(method = "GET") {
  try {
    const res = await fetch("/api/count", {
      method,
      keepalive: method === "POST",
    });
    if (res.ok) updateCount((await res.json()).total);
    if (res.status < 500) return true;
  } catch {}
  if (method === "POST") owe(1);
  // What it was last time.
  try {
    if (total === null) updateCount(parseInt(localStorage.getItem("total") ?? ""));
  } catch {}
  return false;
}
let settling = false;
async function catchUp() {
  if (settling) return;
  settling = true;
  let online = await syncCount();
  // The server takes 20 a minute from one visitor. Any more wait for next time.
  for (let i = 0; i < 15 && online && owe(0) > 0; i++) {
    owe(-1);
    online = await syncCount("POST");
  }
  settling = false;
}
catchUp();
addEventListener("online", catchUp);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) catchUp();
});
const ctx = new AudioContext(),
  gain = ctx.createGain(),
  buffers: Partial<Record<Sound, AudioBuffer>> = {};
// Fireworks over music over a cheer would be too loud together, and distort.
const limiter = new DynamicsCompressorNode(ctx, { threshold: -4, knee: 3, ratio: 20, attack: 0.002, release: 0.15 });
gain.connect(limiter).connect(ctx.destination);
const voice = (i: number, kind: "hello" | "reply" = "reply"): Reply => `${kind}-${String(i + 1).padStart(2, "0")}`;
// What he says as he wakes, and each time he is ready for another worry. A visit doesn't start with
// the one the last visit ended on.
const pickHello = shuffleBag([...hellos.keys()]);
let hello = pickHello();
try {
  if (hello === parseInt(localStorage.getItem("hello") ?? "")) hello = pickHello();
} catch {}
async function loadSound(name: Sound) {
  if (buffers[name]) return;
  const response = await fetch(asset(`/audio/${name}.mp3`));
  if (response.ok) buffers[name] = await ctx.decodeAudioData(await response.arrayBuffer());
}
const audioReady = Promise.allSettled(
  [...sounds, voice(hello, "hello"), ...replies.map((_, i) => voice(i))].map(loadSound),
);
// Everything but his own voice and mouth goes through here, so that it can hold its breath as he eats.
const around = ctx.createGain(),
  band = ctx.createGain();
band.connect(around).connect(gain);
const ears = { theme: makeEar(ctx), show: makeEar(ctx) };
band.connect(ears.show.input);
const foley = makeFoley(ctx, around),
  music = makeMusic(ctx, around, ears.theme.input),
  synth = makeSynth(ctx, band, foley),
  soundsDue = cueClock();
// None of this holds up the page: he can sleep in silence for a moment.
audioReady
  .then(() => music.load("sleep"))
  .then(() => foley.load())
  .then(() => music.load("awake"));
// Queue the loop immediately. Some browsers suspend the context until a gesture.
function unlockAudio() {
  if (ctx.state !== "running") ctx.resume().catch(() => {});
}
for (const event of ["pointerdown", "keydown", "touchend", "click"])
  document.addEventListener(event, unlockAudio, {
    capture: true,
    passive: true,
  });
unlockAudio();
function play(name: Sound, rate = 1) {
  const buffer = buffers[name];
  if (!buffer || state === "safe") return null;
  const s = ctx.createBufferSource();
  s.buffer = buffer;
  s.playbackRate.value = rate;
  s.connect(gain);
  s.start();
  return s;
}
// The sounds of whatever he is doing. Things he does by himself go on all day, so those are soft.
let snored = 0,
  guested = false;
function soundOut(guest: boolean) {
  const { name, t } = stance.doing,
    quiet = state === "safe" || listening;
  const { due, cut } = soundsDue(quiet ? null : name, t);
  if (cut) foley.hush();
  const volume = state === "sleep" ? 0.25 : cue.act ? 0.9 : 0.42;
  for (const [, sound, loud, rate = 1] of due) foley.play(sound, loud * volume, rate * (0.97 + 0.06 * Math.random()));
  // Every other breath is plenty.
  if (stance.snores !== snored && (snored = stance.snores) % 2) foley.play("snore", 0.09);
  if (guest && !guested) foley.play("flutter", 0.4);
  guested = guest;
}
// Lip movement for each recorded reply, measured the first time it is used.
const tracks: Partial<Record<Sound, Track>> = {};
let track: Track | null = null,
  spokenFrom = 0,
  reply: AudioBufferSourceNode | null = null;
function speak(name: Sound) {
  reply = play(name);
  const b = buffers[name];
  if (b) tracks[name] ??= mouthTrack(b.getChannelData(0), b.sampleRate);
  track = tracks[name] ?? babble(2.4);
  spokenFrom = performance.now() / 1000 + (ctx.outputLatency || 0);
}
const speaking = (t: number) => !!track && t < spokenFrom + track.duration;
// When his hello is due, if it is. It is up to read for a little longer than it takes to say.
let greetAt: number | null = null;
const bubble = $("#hello");
function greet() {
  greetAt = null;
  bubble.textContent = hellos[hello];
  bubble.hidden = false;
  speak(voice(hello, "hello"));
  try {
    localStorage.setItem("hello", String(hello));
  } catch {}
  // Have the next one ready for after his meal.
  hello = pickHello();
  loadSound(voice(hello, "hello")).catch(() => {});
}
// His reply is written on a note that floats out of his mouth and unfolds. Then he reads it out, and each
// word appears as he says it.
const letter = $("#letter"),
  written = $("#reply"),
  unfoldTime = 0.95;
let telling: number | null = null;
function writeReply(i: number) {
  delete written.dataset.said;
  written.replaceChildren(
    ...replies[i].split(" ").flatMap((word, at) => {
      const span = document.createElement("span");
      span.textContent = word;
      return at ? [" ", span] : [span];
    }),
  );
}
function tell(i: number) {
  telling = null;
  speak(voice(i));
  const words = [...written.children] as HTMLElement[],
    late = ctx.outputLatency || 0;
  wordTimes(replies[i].split(" "), track!).forEach((at, w) =>
    words[w].style.setProperty("--at", (at + late).toFixed(2) + "s"),
  );
  written.dataset.said = "";
}
function sendLetter(from: Point) {
  const { x, y, width, height } = letter.getBoundingClientRect(),
    dx = from.x - x - width / 2,
    dy = from.y - y - height / 2;
  const at = (k: number, up: number, rest: string) => `translate(${dx * k}px, ${dy * k - up}px) ${rest}`;
  const timing = { duration: unfoldTime * 1000, fill: "backwards" } as const;
  letter.animate(
    [
      { transform: at(1, 0, "rotate(-50deg) scale(.04)"), easing: "ease-out" },
      { transform: at(0.8, 26, "rotate(16deg) scale(.3, .16)"), offset: 0.3, easing: "ease-in-out" },
      { transform: at(0.3, 8, "rotate(-9deg) scale(.42, .2)"), offset: 0.56, easing: "ease-in-out" },
      { transform: at(0, 0, "rotate(2deg) scale(1.03, .34)"), offset: 0.78, easing: "ease-out" },
      { transform: at(0, 0, "scale(.99, 1.05)"), offset: 0.92, easing: "ease-in-out" },
      { transform: "none" },
    ],
    timing,
  );
  for (const el of [letter.querySelector("small")!, $("#done .hint")])
    el.animate([{ opacity: 0 }, { opacity: 0, offset: 0.8 }, { opacity: 1 }], timing);
}
// Whatever he was saying, he stops.
function hush() {
  greetAt = null;
  telling = null;
  bubble.hidden = true;
  reply?.stop();
  reply = track = null;
}
let listening = false;
const cancelVoice = setupVoice(note, ctx, (v) => {
  listening = v;
  if (v) {
    hush();
    shows.stop();
  }
  volume();
});
function volume() {
  gain.gain.value = listening || muted || state === "safe" ? 0 : 1;
}
$("#sound").onclick = () => {
  muted = !muted;
  volume();
  const label = muted ? "Turn sound on" : "Mute sound";
  $("#sound").setAttribute("aria-label", label);
  $("#sound + .tip").textContent = label;
  $("#sound").toggleAttribute("data-muted", muted);
};
function createRenderer() {
  try {
    return new T.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
  } catch (error) {
    // Say so, rather than leaving the loading screen up for ever.
    $("#loading span").textContent = "Worry Monster can't be drawn in this browser. Please try another one.";
    throw error;
  }
}
const renderer = createRenderer(),
  scene = new T.Scene(),
  cam = new T.PerspectiveCamera(45, 1, 1, 5000),
  pipeline = makePipeline(renderer);
app.prepend(renderer.domElement);
function texture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}
const {
  root: monster,
  stance,
  animate,
  detail,
  settle: remember,
  shared: coat,
  ready: monsterReady,
  textures: monsterTextures,
} = makeMonster(scene);
const sparks = makeSparks(scene, font("fredoka"));
const fx = makeFx(scene),
  shows = makeShows(fx, synth, (rate) => play("giggle", rate));
let cue: Cue = { lift: 0, roll: 0 },
  stage: Stage | null = null;
lightRoom(null);
const backdrop = makeBackdrop(scene),
  bg = backdrop.mesh;
backdrop.uniforms.mirror.value = pipeline.mirror;
const updateRoom = roomEffects(app, backdrop, play, (toy, x, y) => {
  if (reduced.matches) return play("sparkle");
  if (toy === "teddy") shows.squeeze({ x, y }, size);
  else shows.toybox({ x, y }, size, performance.now() / 1000);
  // He enjoys that too.
  if (state === "idle" && !listening && !shows.playing)
    shows.act(toy === "teddy" ? "hug" : "cheer", performance.now() / 1000);
});
let W = 1,
  H = 1,
  X = 0,
  Y = 0;
let moving = false;
let grade = 0,
  slow = 0;
function resize() {
  W = app.clientWidth;
  H = app.clientHeight;
  pipeline.resize(W, H, grades[grade]);
  cam.aspect = W / H;
  cam.position.z = H / 2 / Math.tan(Math.PI / 8);
  cam.updateProjectionMatrix();
}
onresize = resize;
resize();
let pointer = [0, 0, -99];
onpointermove = (e) => {
  pointer = [e.clientX / W - 0.5, e.clientY / H - 0.5, performance.now() / 1000];
};
let shownAt = 0;
function show(next: State) {
  hush();
  // The note slides in, except after a serious worry, when things stay still.
  note.toggleAttribute("data-still", state === "safe");
  // On its way out it can't be fed to him again.
  note.inert = next !== "idle";
  if (next !== "happy") delete badge.dataset.jar;
  state = next;
  shownAt = performance.now() / 1000;
  if (next === "safe") {
    treat = null;
    shows.stop();
  }
  $("#noInternet").hidden = navigator.onLine;
  app.dataset.state = next;
  for (const [id, s] of Object.entries({
    wake: "sleep",
    note: "idle",
    done: "happy",
    safe: "safe",
  }))
    $("#" + id).hidden = s !== next;
  pet.disabled = ["eat", "safe"].includes(next);
  pet.setAttribute("aria-label", next === "sleep" ? "Tap to wake him" : "Tickle him");
  volume();
}
function wake() {
  ctx.resume();
  show("idle");
  // After his yawn.
  greetAt = shownAt + (reduced.matches ? 0.3 : 1.6);
  music.play("awake");
  // The stretch and yawn he wakes up with, which are over in a second.
  if (!reduced.matches) foley.play("yawn", 0.3, 1.6, gain);
}
$("#wake").onclick = wake;
let hatTap = -10,
  bagTap = -10,
  typed = -10;
input.addEventListener("input", () => {
  typed = performance.now() / 1000;
  if (!input.value) delete note.dataset.spoken;
});
// Bubbles and balloons pop when touched, wherever they are. That touch does nothing else.
let popped = -10,
  tickled: number[] = [];
const onScreen = (e: MouseEvent): Point => {
  const r = app.getBoundingClientRect();
  return { x: e.clientX - r.left - W / 2, y: H / 2 - (e.clientY - r.top) };
};
app.addEventListener(
  "pointerdown",
  (event) => {
    if ((event.target as Element).closest("#note,#done,#safe,header")) return;
    const at = onScreen(event),
      hit = fx.pop(at.x, at.y);
    if (!hit) return;
    popped = performance.now() / 1000;
    synth.pop();
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * 2 * Math.PI,
        speed = hit.w * (2 + Math.random());
      fx.add({
        kind: "glow",
        x: hit.x + Math.cos(a) * hit.w * 0.4,
        y: hit.y + Math.sin(a) * hit.w * 0.4,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        rise: -160,
        drag: 3,
        w: hit.w * 0.16,
        life: 0.5,
        color: hit.color ?? [0.75, 0.9, 1],
        light: 0.8,
      });
    }
  },
  true,
);
app.addEventListener(
  "click",
  (event) => {
    if (performance.now() / 1000 - popped > 0.5) return;
    popped = -10;
    event.stopPropagation();
  },
  true,
);
pet.onclick = (event) => {
  if (state === "sleep") return wake();
  if (listening || danger(input.value)) return;
  const now = performance.now() / 1000;
  if (event.detail && stage && !reduced.matches) {
    const { x, y } = onScreen(event);
    const near = (p: Point, k: number) => Math.hypot(p.x - x, p.y - y) < Math.max(20, size * k);
    if (stage.horns.some((horn) => near(horn, 0.1))) return shows.candles(now);
    if (near(stage.nose, 0.055) && !shows.playing) {
      synth.boop();
      jig = -10;
      return shows.act("sneeze", now);
    }
  }
  if (now - Math.max(jig, hatTap, bagTap) < 0.42) return;
  const r = pet.getBoundingClientRect();
  side = event.detail ? (event.clientX < r.left + r.width / 2 ? -1 : 1) : Math.random() < 0.5 ? -1 : 1;
  bonusTime = now;
  bonus = pickBonus();
  if (
    event.detail &&
    event.clientY - r.top < r.height * 0.19 &&
    Math.abs(event.clientX - r.left - r.width * 0.58) < r.width * 0.18
  ) {
    hatTap = now;
    jig = -10;
    if (bonus === null) bonus = "visitor";
    play("sparkle");
    return;
  }
  if (
    event.detail &&
    Math.abs(event.clientY - r.top - r.height * 0.73) < r.height * 0.1 &&
    Math.abs(event.clientX - r.left - r.width * 0.25) < r.width * 0.1
  ) {
    bagTap = now;
    jig = -10;
    play("crumple");
    return;
  }
  // Too much tickling, too quickly, on a full tummy.
  tickled = [...tickled.filter((at) => now - at < 6), now];
  if (tickled.length >= 6 && !shows.playing && !reduced.matches) {
    tickled = [];
    jig = -10;
    bonus = null;
    return shows.act("hiccup", now);
  }
  jig = now;
  tickle = pickTickle();
  play("giggle", { squeak: 1.16, sway: 0.91, hiccups: 1.06, flap: 1.12, shy: 0.96 }[tickle]);
  if (tickle === "shy" && !bonus) bonus = "hearts";
  if (tickle === "flap" && !bonus) bonus = "notes";
};
$("#back").onclick = () => {
  show("idle");
  input.focus();
};
// One material for every note: a new one each time would be compiled again,
// which stalls the animation just as he is fed.
const sheet = makePaper(texture(1, 1, () => {}));
// The scrap of paper as it looks on the page, torn edge and all. Long worries are written smaller, to fit.
function drawScrap(scrap: HTMLElement, lead: string, text: string) {
  const { offsetWidth: w, offsetHeight: h } = scrap,
    k = 840 / w,
    // How much larger than its smallest size the page has it: --px in globals.css.
    px = parseFloat(getComputedStyle(scrap).lineHeight) / 30;
  return texture(840, Math.round(h * k), (c) => {
    c.scale(k, k);
    c.beginPath();
    for (const [, x, y] of getComputedStyle(scrap, ":before").clipPath.matchAll(/([\d.]+)(?:%|px) ([\d.]+)(?:%|px)/g))
      c.lineTo((+x * w) / 100, (+y * h) / 100);
    c.clip();
    c.fillStyle = "#fffaed";
    c.fillRect(0, 0, w, h);
    c.fillStyle = "#cfdbe8";
    for (let y = 12 * px - 1; y < h; y += 30 * px) c.fillRect(0, y, w, 1);
    c.fillStyle = "#e8a0a0aa";
    c.fillRect(14 * px, 0, 1, h);
    c.fillStyle = "#422f52";
    const write = (size: number) => {
      c.font = `bold ${size * px}px ${font("nunito")}`;
      const lines = lead ? [lead, ""] : [""];
      for (const word of text.split(/\s+/)) {
        const longer = `${lines.at(-1)} ${word}`.trim();
        if (lines.at(-1) && c.measureText(longer).width > w - 48 * px) lines.push(word);
        else lines[lines.length - 1] = longer;
      }
      return lines;
    };
    // Each size of writing: where its first line goes, how far apart they are, and how many fit.
    const sizes = [
      [21, 37, 30, 3],
      [14, 30, 18, 6],
      [11, 26, 14, 8],
    ] as const;
    const [size, top, step] = sizes.find(([size, , , most]) => write(size).length <= most) ?? sizes[2];
    write(size).forEach((line, i) => c.fillText(line, 26 * px, (top + i * step) * px, w - 48 * px));
  });
}
let events: [number, Sound | "whoosh"][] = [],
  origin = 0,
  aside = 0;
$("#feed").onclick = () => {
  cancelVoice();
  bonus = null;
  jig = hatTap = bagTap = -10;
  const text = input.value.trim();
  if (!text) return input.focus();
  // What the scrap on the page says, which is what he picks up.
  const lead = note.dataset.spoken === undefined ? $("#lead").textContent : "";
  input.value = "";
  delete note.dataset.spoken;
  if (danger(text)) {
    show("safe");
    return;
  }
  const scrap = $("#scrap"),
    r = scrap.getBoundingClientRect(),
    { offsetWidth: width, offsetHeight: height } = scrap;
  origin = H / 2 - r.y - r.height / 2;
  if (real) aside = r.x + r.width / 2 - W / 2;
  const cloth = makeSheet(width, height, Math.min(72, size * 0.23)),
    shape = new T.PlaneGeometry(1, 1, cloth.cols - 1, cloth.rows - 1),
    attribute = (name: string, array: Float32Array, size: number) =>
      shape.setAttribute(name, new T.BufferAttribute(array, size).setUsage(T.DynamicDrawUsage));
  attribute("position", cloth.drawn, 3);
  attribute("before", cloth.before, 3);
  attribute("shade", cloth.shade, 1);
  const mesh = new T.Mesh(shape, sheet.material);
  sheet.follow(mesh);
  sheet.uniforms.map.value = drawScrap(scrap, lead ?? "", text);
  scene.add(mesh);
  mesh.renderOrder = 30;
  mesh.frustumCulled = false;
  paper = { mesh, sheet: cloth };
  meal = pickMeal();
  // Some worries are spicy. Never for someone whose worry is about fire.
  const still = reduced.matches;
  word = still ? null : magicWord(text, pickShow);
  treat = word ?? (still || (n + 1) % 10 ? null : "yay");
  burst = pickBurst();
  if (word === "dragon" || (mild >= 3 && !word)) burst = "fire";
  while (burst === "fire" && word !== "dragon" && (still || word || aboutFire(text))) burst = pickBurst();
  mild = burst === "fire" ? 0 : mild + 1;
  shows.close(performance.now() / 1000);
  shows.fresh();
  side = Math.random() < 0.5 ? -1 : 1;
  crumbs.forEach(scatter);
  confetti.forEach(scatter);
  start = performance.now() / 1000;
  landed = false;
  show("eat");
  events = [
    [0.3, "crumple"],
    [throwTime.start, "whoosh"],
    [gulpTime, "gulp"],
    [1.4, "chew"],
    [3.7, "burp"],
    [burst === "fire" ? 5.5 : 4.35, "sparkle"],
  ];
  const { currentTime: now } = ctx;
  around.gain.cancelScheduledValues(now);
  around.gain.setValueAtTime(1, now + breathHeld.start);
  around.gain.linearRampToValueAtTime(0.02, now + breathHeld.down);
  around.gain.setValueAtTime(0.02, now + breathHeld.end);
  around.gain.setTargetAtTime(1, now + breathHeld.end, 0.09);
};
const spicyReply = replies.findIndex((line) => line.includes("Spicy"));
// What is left of the worry goes in the jar, and counts once it lands.
let landed = true,
  landedAt = -10,
  mouthAt: Point = { x: 0, y: 0 },
  jarAt: Point = { x: 0, y: 0 };
function carry(p: number) {
  const flying = p > 0 && p < 1 && !landed;
  leftover.style.visibility = flying ? "visible" : "hidden";
  if (!flying) return;
  if (!badge.dataset.jar) {
    badge.dataset.jar = "open";
    foley.play("whoosh", 0.25, 1.5);
  }
  const { x, y, width, height } = jar.getBoundingClientRect(),
    at = toJar(p, mouthAt, { x: x + width / 2, y: y + height * 0.42 }),
    grow = smooth(p, 0, 0.3) * (1.5 - 0.75 * smooth(p, 0.4, 1));
  leftover.style.transform = `translate(${at.x}px, ${at.y}px) rotate(${-560 * p}deg) scale(${grow})`;
}
function land() {
  landed = true;
  landedAt = performance.now() / 1000;
  const { x, y, width, height } = jar.getBoundingClientRect();
  jarAt = { x: x + width / 2 - W / 2, y: H / 2 - y - height / 2 };
  badge.dataset.jar = "landed";
  if (!reduced.matches) foley.play("ting", 0.3);
  n++;
  try {
    localStorage.setItem("eaten", String(n));
  } catch {}
  if (total !== null) updateCount(total + 1);
  // Trying out a look feeds nobody: everyone's total stays as it is.
  if (!real) syncCount("POST");
}
function finish() {
  if (!landed) land();
  carry(1);
  const last = word ? showReply[word] : burst === "fire" ? spicyReply : pickReply();
  writeReply(last);
  show("happy");
  if (reduced.matches) return tell(last);
  telling = last;
  sendLetter(mouthAt);
}
// His reply stays up until it is tapped, however long that takes to read.
$("#letter").onclick = (event) => {
  if (state !== "happy") return;
  hatTap = bagTap = jig = -10;
  bonus = null;
  show("idle");
  greetAt = shownAt + 0.5;
  // Someone at a keyboard carries on from where the note was. On a phone this would open the keyboard.
  if (!event.detail) input.focus();
};
const scatter = (bit: { x: number; y: number }) => {
  bit.x = Math.random();
  bit.y = Math.random();
  return bit;
};
const several = (n: number) => Array.from({ length: n }, () => scatter({ x: 0, y: 0 }));
const dust = several(26),
  crumbs = several(20),
  confetti = several(22);
let placed = "",
  base = 0,
  size = 0,
  last = 0,
  mood = { lamp: 1, moon: 1 },
  swell = 0;
const glide = { x: 0, y: 0 };

// Loose things in the air. Positions are in body lengths from the seat.
type Air = {
  t: number;
  u: number;
  still: boolean;
  phase: number;
  guest: Guest | null;
  props: Prop[];
  mouth: [number, number];
};
function decorate({ t, u, still, phase, guest, props, mouth }: Air) {
  const put = (kind: string, x: number, y: number, s: number, opacity = 1, turn = 0, wide = 1) =>
    sparks.add(kind, x * size, base + y * size, s * size, opacity, turn, wide);
  sparks.begin();
  if (!still && state !== "safe")
    dust.forEach(({ x, y }, i) => {
      const f = (y + t * (0.018 + 0.016 * x)) % 1;
      const drift = 0.03 * Math.sin(t * 0.4 + i * 2) + 0.012 * Math.sin(t * 1.1 + i);
      sparks.add(
        "glow",
        (x - 0.5 + drift) * W,
        (f - 0.5) * H,
        5 + 13 * ((i * 0.37) % 1) ** 2,
        Math.sin(f * Math.PI) * (0.3 + 0.24 * Math.sin(t * 1.3 + i * 5)),
      );
    });
  if (state === "sleep" && !still)
    for (let i = 0; i < 3; i++) {
      const f = (t * 0.235 + i / 3) % 1;
      put(
        i % 2 ? "Z" : "z",
        0.3 + 0.2 * f + 0.035 * Math.sin(f * 8 + i),
        0.8 + 0.36 * f,
        0.055 + 0.075 * f,
        smooth(f, 0, 0.18) * (1 - smooth(f, 0.7, 1)) * 0.95,
        -0.16 + 0.2 * Math.sin(f * 7 + i),
      );
    }
  for (const p of props) put(p.symbol, p.x, p.y, p.size * 1.25, p.opacity, -p.rotation);
  if (guest) {
    const { x, y, scale } = guest,
      flap = 0.28 + 0.72 * Math.abs(Math.sin(t * 15)),
      tilt = 0.42 * Math.sin(t * 6);
    put("glow", x, y, 0.42 * scale, 0.5);
    for (const d of [-1, 1])
      put(
        "wing",
        x + d * 0.045 * flap * scale * Math.cos(tilt),
        y + d * 0.045 * flap * scale * Math.sin(tilt),
        0.115 * scale,
        1,
        tilt + d * 0.16,
        d * flap,
      );
    put("insect", x, y, 0.085 * scale, 1, tilt);
  }
  if (bonus === "hearts" || bonus === "notes")
    for (let i = 0; i < 5; i++) {
      const f = (t - bonusTime - 0.12 - i * 0.13) / 1.3,
        d = i % 2 ? 1 : -1;
      if (f <= 0 || f >= 1) continue;
      put(
        bonus === "hearts" ? "heart" : i % 2 ? "notes" : "note",
        d * (0.25 + 0.03 * i + 0.09 * Math.sin(f * 5 + i)),
        0.58 + 0.56 * (1 - (1 - f) ** 1.6),
        (0.075 + 0.014 * i) * smooth(f, 0, 0.16),
        1 - smooth(f, 0.62, 1),
        0.25 * Math.sin(f * 6 + i),
      );
    }
  const [mx, my] = mouth;
  if (!still && state === "eat" && u >= 1.4 && u < 3.7)
    crumbs.forEach(({ x, y }, i) => {
      const f = (phase - Math.floor(i / 4) - y * 0.25) / 0.95;
      if (f <= 0 || f >= 1) return;
      const d = i % 2 ? 1 : -1;
      put(
        "scrap",
        mx + d * (0.07 + (0.12 + 0.2 * x) * f),
        my + 0.02 + (0.14 + 0.22 * y) * f - 0.62 * f * f,
        0.025 + 0.026 * x,
        1 - smooth(f, 0.75, 1),
        d * f * (4 + 5 * y) + x * 6,
        Math.cos(f * 9 + x * 6),
      );
    });
  const b = u - 3.7;
  if (!still && state === "eat" && b > 0 && burst !== "fire") {
    // The burp itself: a ring, a warm breath, then whatever the worry became.
    const ring = b / 0.5;
    if (ring < 1) put("ring", mx, my, 0.18 + 0.95 * (1 - (1 - ring) ** 2), 0.75 * (1 - ring) ** 1.4);
    for (let i = 0; i < 9; i++) {
      const f = (b - i * 0.05) / 0.8,
        a = i * 2.4,
        out = 1 - (1 - f) ** 2;
      if (f > 0 && f < 1)
        put(
          "puff",
          mx + (0.06 + 0.36 * out) * Math.cos(a),
          my + 0.05 + 0.3 * out + 0.15 * out * Math.sin(a),
          0.07 + 0.2 * out,
          0.55 * smooth(f, 0, 0.16) * (1 - f) ** 1.2,
          a + f,
        );
    }
    // The last two come out as real bubbles and paper instead (see drawFrame).
    const loose = burst === "bubbles" || burst === "confetti" ? [] : confetti;
    loose.forEach(({ x, y }, i) => {
      const f = (b - 0.12 * x) / 1.12;
      if (f <= 0 || f >= 1) return;
      const angle = (i * 2 * Math.PI) / confetti.length,
        out = 1 - (1 - f) ** 2.6;
      let px = (x - 0.5) * 1.5 * out,
        py = (0.24 + 0.5 * y) * out + 0.12 * out - 0.5 * f * f;
      if (burst === "heart") {
        const r = 0.0165 * Math.min(1, out * 1.35) * (1 + 0.05 * Math.sin(b * 18));
        px = r * 16 * Math.sin(angle) ** 3;
        py =
          0.17 +
          r * (13 * Math.cos(angle) - 5 * Math.cos(2 * angle) - 2 * Math.cos(3 * angle) - Math.cos(4 * angle)) +
          f * 0.24;
      } else if (burst === "halo") {
        px = 0.5 * out * Math.cos(angle + f * 0.8);
        py = 0.32 * out + 0.13 * out * Math.sin(angle + f * 0.8);
      } else if (burst === "spiral") {
        const k = out * (0.35 + (0.65 * i) / confetti.length);
        px = 0.56 * k * Math.cos(angle * 2 + f * 5);
        py = 0.22 * out + 0.4 * k * Math.sin(angle * 2 + f * 5);
      }
      const kind = burst === "heart" || i % 3 === 0 ? "heart" : i % 3 === 1 ? "star" : "twinkle";
      put(
        kind,
        mx + px,
        my + py,
        (0.05 + 0.045 * y) * smooth(f, 0, 0.1) * (kind === "twinkle" ? 1.2 + 0.4 * Math.sin(b * 30 + i) : 1),
        1 - smooth(f, 0.66, 1),
        burst === "heart" ? 0.2 * Math.sin(b * 9 + i) : (x - 0.5) * f * 7,
      );
    });
  }
  sparks.end();
}

type Flight = { u: number; f: number; still: boolean; trackX: number; trackY: number; mouth: [number, number] };
function foldPaper({ mesh, sheet: cloth }: Paper, { u, f, still, trackX, trackY, mouth }: Flight) {
  const lift = still ? 0 : lifting(u);
  if (!still) {
    cloth.to(u);
    for (const name of ["position", "before", "shade"]) mesh.geometry.attributes[name].needsUpdate = true;
    mesh.geometry.computeVertexNormals();
  }
  sheet.uniforms.creased.value = still ? 0 : squeezing(u);
  const bite = smooth((f - 0.83) / 0.17),
    burnt = burst === "fire" && !still ? smooth((u - 0.55) / 0.7) : 0,
    arc = Math.sin(Math.PI * f);
  const launch = origin + (still ? 0 : handAt(u));
  const z = still ? 3 : 3 + 22 * lift + arc * 44;
  const projection = 1 - z / cam.position.z;
  // Falls into shadow and shrinks away as it passes the teeth.
  sheet.uniforms.tint.value.setRGB(1 - 0.6 * burnt, 1 - 0.76 * burnt, 1 - 0.84 * burnt).multiplyScalar(1 - 0.72 * bite);
  mesh.scale.setScalar((1 - 0.86 * bite) * projection);
  sheet.uniforms.opacity.value = 1 - smooth((f - 0.95) / 0.05);
  mesh.position.set(
    projection * (aside * (1 - lift) * (1 - f) + size * (still ? 0 : trackX) + mouth[0] * size * f),
    projection * (launch * (1 - f) + (base + mouth[1] * size) * f + (still ? 0 : trackY * size)),
    z,
  );
  mesh.rotation.set(
    f * 4.2,
    f * 3,
    // The scrap on the page is tilted too.
    0.035 - side * f * (meal === "zigzag" ? 8 : 4.8),
  );
}
function tossPaper({ mesh }: Paper) {
  scene.remove(mesh);
  mesh.geometry.dispose();
  sheet.uniforms.map.value.dispose();
  paper = null;
}

function watchSpeed(dt: number) {
  // Steady slowness counts. One long frame, as when loading or coming back to the tab, barely does.
  if (dt <= 0 || grade === grades.length - 1 || studio.pinned) return;
  const frame = Math.min(dt, 0.05);
  slow = approach(slow, frame, 0.8, frame);
  if (slow > 1 / 38) {
    grade++;
    slow = 0;
    detail(grades[grade].fur);
    resize();
  }
}

// Props that shows.frame draws, as they glow or are see-through. The rest are on the sparks' sheet.
const inFx = new Set(["flame", "fireball", "smoke", "bubble", "firefly", "flake", "star"]);
let burped = false;
function drawFrame(ms: number) {
  const still = reduced.matches,
    t = ms / 1000,
    u = state === "eat" ? t - start : -1;
  const elapsed = Math.max(0, t - last),
    dt = Math.min(0.1, elapsed);
  last = t;
  watchSpeed(elapsed);
  while (events.length && events[0][0] <= u) {
    const [due, name] = events.shift()!;
    // Coming back to a hidden tab: don't play every missed sound at once.
    if (u - due > 0.6) continue;
    if (name === "whoosh") {
      foley.play(name, 0.5);
      continue;
    }
    play(
      name,
      name === "burp"
        ? { fountain: 1, heart: 1.14, spiral: 0.89, halo: 1.06, bubbles: 1.22, confetti: 1.1, fire: 0.72 }[burst]
        : name === "gulp"
          ? 0.94 + 0.17 * Math.random()
          : 1,
    );
  }
  if (treat && u >= (burst === "fire" ? 5.6 : 3.75)) {
    shows.start(treat, t);
    treat = null;
  }
  // The scrap lands just before he replies.
  const landing = 3.7 + burpTime(burst) - 0.3;
  if (state === "eat" && !still) carry((u - landing) / scrapTime + 1);
  if (!landed && u >= landing) land();
  if (u >= 3.7 + burpTime(burst)) finish();
  if (telling !== null && t - shownAt > unfoldTime) tell(telling);
  if (still || listening || state === "safe" || t - typed < 0.25) bonus = null;
  if (greetAt !== null && t > greetAt) greet();
  if (!bubble.hidden && t > spokenFrom + (track?.duration ?? 0) + 2.5) bubble.hidden = true;
  const guest = bonus === "visitor" ? visitor(t - bonusTime) : null;
  const phase = chewPhase(meal, u);
  const thrown = still ? 0 : toss(u);
  const [trackX, trackY] = flight(meal, thrown, side);

  const sleeping = state === "sleep";
  const floor = sleeping
    ? H * 0.79
    : state === "safe"
      ? Math.min(H * 0.76, H * 0.91 - 188)
      : Math.min(H * 0.795, H - 180);
  const target =
    0.9 *
    Math.min(W * 0.795, (floor - H * (H < 620 && !sleeping ? 0.13 : 0.23)) * 0.77, 450) *
    (1 + 0.03 * Math.min(grown, 10));
  const settle = still || !size ? 1e3 : 7.5;
  size = approach(size, target, settle, dt || 1);
  base = approach(base, H / 2 - floor, settle, dt || 1);

  // Follow the pointer from his face, and lose interest once it stops.
  const interest = still ? 0 : 1 - smooth(t - pointer[2], 3.5, 6);
  const faceY = (base + size * 0.62) / H;
  X = clamp((pointer[0] * W) / (size * 2.1), -0.55, 0.55) * interest;
  Y = clamp(((pointer[1] + faceY) * H) / (size * 2.1), -0.55, 0.55) * interest;

  const props = animate({
    state,
    time: t,
    u,
    X,
    Y,
    still,
    jig,
    guest,
    beat: music.beat(),
    phase,
    thrown,
    trackX,
    trackY,
    tickle,
    side,
    meal,
    burst,
    hatTap,
    bagTap,
    typed,
    typing: typed > jig && t - typed < 1.6,
    listening,
    track,
    spoken: t - spokenFrom,
    act: cue.act ?? null,
  });
  soundOut(!!guest);
  setMood(mood);
  const { standing, hop, sway, squash, mouth, feet } = stance;
  monster.scale.setScalar(size / 100);
  monster.position.y = base + cue.lift * size;
  monster.rotation.z = cue.roll;
  // Shadows spread as he sinks into the rug and let go when he hops.
  const air = 1 / (1 + (hop + cue.lift) * 9);
  const lean = sway * size;
  backdrop.contact(
    0,
    lean * 0.25,
    base + size * (0.035 + 0.035 * standing),
    size * (1.32 - 0.24 * standing - squash) * (0.8 + 0.2 * air),
    size * 0.29,
    (0.8 - 0.2 * standing) * (0.45 + 0.55 * air),
  );
  for (const [i, d] of [-1, 1, 0].entries())
    backdrop.contact(
      i + 1,
      size * (d ? mix(d * 0.205, feet[i][0], standing) : 0) + lean * 0.1,
      base + size * (d ? 0.006 + 0.018 * standing : 0.024),
      size * (d ? 0.4 - 0.1 * standing : 0.74) * (1 - squash * 0.6),
      size * (d ? 0.085 : 0.13),
      air ** 2 * (d ? 1 / (1 + feet[i][1] * 14) : 1 - standing),
    );
  const petBox = size.toFixed(1) + "px",
    petTop = (H / 2 - base - size).toFixed(1) + "px";
  if (petBox + petTop !== placed) {
    placed = petBox + petTop;
    Object.assign(pet.style, { width: petBox, height: petBox, top: petTop });
    bubble.style.top = petTop;
  }
  // The rug centre sits 86% down the original room. Project it to the seat.
  const depth = 1 + 500 / cam.position.z;
  const roomHeight = (H / 2 - base + 14) / 0.86;
  bg.scale.set(Math.max(W + (real ? 90 : 32), (roomHeight * 16) / 9) * depth, roomHeight * 2 * depth, 1);
  bg.position.y = (H / 2 + 14 - roomHeight) * depth;
  const scenery = backdrop.uniforms;
  scenery.spread.value.set(bg.scale.x / depth, bg.scale.y / depth, 0, bg.position.y / depth);
  scenery.screen.value.set(W, H);
  scenery.reflects.value = pipeline.reflects ? 1 : 0;
  scenery.time.value = still ? 0 : t % 1000;
  const roaring = burst === "fire" ? 2.4 * breath(u - 3.7).flame : 0;
  const shake = still || u < 3.7 ? 0 : 6 * Math.exp(-(u - 3.7) * 6) + roaring;
  cam.position.x = shake * Math.sin(t * 71);
  cam.position.y = shake * Math.cos(t * 83);
  if (real) {
    // Held by hand: never quite still, and it leans a little towards the pointer.
    const by = Math.min(W, 1100);
    glide.x = approach(glide.x, X * by * 0.05, 2.2, dt);
    glide.y = approach(glide.y, -Y * by * 0.02, 2.2, dt);
    const aim = studio.aim?.(t) ?? {
      x: still ? 0 : glide.x + by * 0.005 * Math.sin(t * 0.31),
      y: still ? 0 : glide.y + by * 0.003 * Math.sin(t * 0.43 + 1),
      zoom: 1,
    };
    cam.position.x += aim.x;
    cam.position.y += aim.y;
    cam.zoom = aim.zoom;
    cam.updateProjectionMatrix();
    scenery.lens.value.set(cam.position.x, cam.position.y, cam.zoom, depth);
  }
  if (paper) {
    if (u >= throwTime.end) tossPaper(paper);
    else foldPaper(paper, { u, f: thrown, still, trackX, trackY, mouth });
  }
  // The room moves with whatever tune he is having. Not while someone is writing.
  const calm = still || muted || listening || state === "safe" || t - typed < 1.6,
    disco = shows.playing === "disco",
    heard = {
      theme: ears.theme.hear(dt, !calm && !disco && !speaking(t)),
      show: ears.show.hear(dt, !calm && disco),
    },
    pulse = still ? 0 : Math.max(heard.theme, heard.show);
  swell = still ? 0 : approach(swell, pulse, 0.7, dt);
  // Where things come out of him, now that he has moved.
  const spot = ([x, y]: [number, number]): Point => ({
    x: (x * Math.cos(cue.roll) - y * Math.sin(cue.roll)) * size,
    y: base + (cue.lift + x * Math.sin(cue.roll) + y * Math.cos(cue.roll)) * size,
  });
  stage = {
    t,
    dt,
    W,
    H,
    size,
    base,
    pulse,
    mouth: spot(mouth),
    nose: spot(stance.nose),
    horns: [spot(stance.horns[0]), spot(stance.horns[1])],
    ears: [spot(stance.ears[0]), spot(stance.ears[1])],
    free: !listening && ((state === "idle" && t - typed > 1.6) || (state === "happy" && t - shownAt > 1.05)),
  };
  mouthAt = { x: stage.mouth.x + W / 2, y: H / 2 - stage.mouth.y };
  if (still) cue = { lift: 0, roll: 0 };
  else {
    cue = shows.frame(stage, props);
    if (state === "eat") {
      if (burst === "fire") {
        const note = paper ? { x: paper.mesh.position.x, y: paper.mesh.position.y } : null;
        shows.spicy(stage, u, note, Math.min(72, size * 0.23), side);
      } else if (u >= 3.72 && !burped) {
        burped = true;
        if (burst === "bubbles") shows.froth(stage.mouth, size);
        if (burst === "confetti")
          for (const d of [-1, 1]) shows.confetti(stage.mouth.x, stage.mouth.y, d, size * 0.72, 30);
      }
    } else burped = false;
  }
  // The music makes way for a show's own tune, and for him when he talks.
  const talking = speaking(t);
  music.volume(
    shows.playing === "disco" || shows.playing === "party" ? levels.show : talking ? levels.talking : levels.normal,
  );
  const ring = ripple(still ? -1 : t - landedAt);
  fx.ripple(jarAt.x, jarAt.y, ring.reach * Math.hypot(W, H), 0.6 * ring.bright);
  fx.frame(t, dt, W, H, cam.position.x, cam.position.y);
  decorate({ t, u, still, phase, guest, props: props.filter((p) => !p.at && !inFx.has(p.symbol)), mouth });
  mood = updateRoom({
    petSize: size,
    W,
    H,
    cam,
    t,
    still,
    blocked: state === "safe" || listening || state === "eat",
    quiet: t - typed < 1.6,
    pulse,
    swell,
    hush: still ? 0 : hushed(u),
  });
  // After a pause, or before the first picture, there is no movement to follow.
  if (elapsed > 0.3 || !moving) remember(cam);
  moving = true;
  pipeline.render(scene, cam, { dt: elapsed, still });
  remember(cam);
}
async function loadRoom() {
  const [room, floor] = await Promise.all(
    ["room", "floor"].map(async (name) => {
      const img = new Image();
      img.src = asset(`/img/${name}.webp`);
      await img.decode().catch(() => {});
      return img;
    }),
  );
  const { naturalWidth: w, naturalHeight: h } = room;
  if (!w) return;
  const picture = document.createElement("canvas");
  picture.width = w;
  picture.height = 2 * h;
  const c = picture.getContext("2d")!;
  // Below the photo the same boards carry on towards us, into the dark.
  c.fillStyle = "#211526";
  c.fillRect(0, 0, w, 2 * h);
  c.drawImage(room, 0, 0);
  if (floor.naturalWidth) c.drawImage(floor, 0, h - 24);
  const shade = c.createLinearGradient(0, h * 0.95, 0, h * 1.42);
  shade.addColorStop(0, "#21152600");
  shade.addColorStop(0.4, "#21152690");
  shade.addColorStop(1, "#211526");
  c.fillStyle = shade;
  c.fillRect(0, h * 0.95, w, 1.05 * h);
  backdrop.show(picture, (map) => pipeline.surface(map, 1.6));
  lightRoom(room);
}
async function startApp() {
  const loading = $("#loading");
  const retry = setTimeout(() => {
    loading.querySelector("span")!.textContent = "Still loading…";
    const button = document.createElement("button");
    button.textContent = "Try again";
    button.onclick = () => location.reload();
    loading.append(button);
  }, 15000);
  // The logo comes as its backing and the pieces that go on it, and is no use without both.
  const pieces = new Image();
  pieces.src = asset("/img/logo-parts.webp");
  await Promise.allSettled([
    monsterReady,
    loadRoom(),
    cloudReady,
    audioReady,
    Promise.all([$<HTMLImageElement>("h1 img").decode(), pieces.decode()]).catch(() => {
      $("h1").textContent = "Worry Monster";
    }),
    document.fonts.load("600 20px " + font("fredoka")),
    document.fonts.load("700 16px " + font("nunito")),
  ]);
  await document.fonts.ready;
  // Draw the sleeping pose behind the splash before revealing any controls.
  resize();
  // Send him and the note to the graphics card now, so the first yawn or feed
  // doesn't stutter.
  for (const map of [...monsterTextures, ...sparks.textures]) renderer.initTexture(map);
  const sample = new T.Mesh(new T.PlaneGeometry(1, 1), sheet.material);
  sample.geometry.setAttribute("shade", new T.BufferAttribute(new Float32Array(4).fill(1), 1));
  if (coat.colour.value) coat.surface.value = pipeline.surface(coat.colour.value, 2);
  scene.add(sample);
  fx.warm(renderer);
  pipeline.warm(scene, cam);
  scene.remove(sample);
  sample.geometry.dispose();
  drawFrame(performance.now());
  clearTimeout(retry);
  delete app.dataset.loading;
  // Hidden, not removed: React put it there.
  loading.hidden = true;
  if (state === "sleep") music.play("sleep");
  if (!real) startOffline();
  // Fast screens (120Hz and up) gain nothing here but a warm phone.
  let drawn = 0;
  renderer.setAnimationLoop((ms) => {
    if (ms - drawn < 10) return;
    drawn = ms;
    drawFrame(ms);
  });
}
startApp();

const shareMenu = $("#shareMenu"),
  copied = $("#copyLink b"),
  copyLabel = copied.textContent;
shareMenu.addEventListener("toggle", () => (copied.textContent = copyLabel));
$("#copyLink").onclick = async () => {
  try {
    await navigator.clipboard.writeText(site.url);
    copied.textContent = "Copied!";
  } catch {
    // Not allowed to: show the address, to copy by hand.
    copied.textContent = site.url.replace("https://", "");
  }
};
const more = $("#shareMore");
more.hidden = !navigator.share;
more.onclick = () => {
  shareMenu.hidePopover();
  // Rejects when they change their mind.
  navigator.share({ title: site.name, text: site.invitation, url: site.url }).catch(() => {});
};
for (const link of shareMenu.querySelectorAll("a")) link.onclick = () => shareMenu.hidePopover();

// The flags that explain something, in a bubble: on hover, on keyboard focus, or pinned open by a tap.
const flags: { wrap: HTMLElement; describe: (show: boolean) => void }[] = [
  ...document.querySelectorAll<HTMLElement>(".flagWrap"),
].map((wrap) => {
  const button = wrap.querySelector("button")!,
    bubble = wrap.querySelector<HTMLElement>(".bubble")!;
  let pinned = false;
  const describe = (show: boolean, sticky = false) => {
    pinned = sticky;
    if (show) {
      shareMenu.hidePopover();
      for (const flag of flags) if (flag.wrap !== wrap) flag.describe(false);
    }
    bubble.hidden = !show;
    button.setAttribute("aria-expanded", String(show));
  };
  wrap.onpointerenter = (e) => {
    if (e.pointerType === "mouse" && !pinned) describe(true);
  };
  wrap.onpointerleave = () => {
    if (!pinned && !button.matches(":focus-visible")) describe(false);
  };
  button.onfocus = () => {
    if (button.matches(":focus-visible")) describe(true);
  };
  button.onblur = () => describe(false);
  button.onclick = () => describe(!pinned, !pinned);
  return { wrap, describe };
});
document.addEventListener("pointerdown", (e) => {
  for (const { wrap, describe } of flags) if (!wrap.contains(e.target as Node)) describe(false);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") for (const { describe } of flags) describe(false);
});
// An old secret, for anyone at a keyboard.
const secret = secretKeys();
document.addEventListener("keydown", (e) => {
  if (!secret(e.key) || state !== "idle" || reduced.matches || listening) return;
  e.preventDefault();
  if (e.target === input) input.value = input.value.replace(/b$/i, "");
  typed = -10;
  shows.start("disco", performance.now() / 1000);
});
