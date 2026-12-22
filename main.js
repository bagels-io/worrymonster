import { cloudReady, roomEffects } from "./room.js";
import { danger } from "./danger.js";
import { fitInput } from "./fit.js";
import { makeSparks } from "./sparks.js";
import { approach, babble, clamp, mouthTrack, smooth } from "./motion.js";
import {
  shuffleBag,
  tickles,
  meals,
  bursts,
  chewPhase,
  flight,
  visitor,
} from "./surprises.js";
const pickTickle = shuffleBag(tickles),
  pickMeal = shuffleBag(meals),
  pickBurst = shuffleBag(bursts);
const pickBonus = shuffleBag([
  "visitor",
  "hearts",
  "notes",
  null,
  null,
  null,
  null,
]);
let tickle = "squeak",
  meal = "bank",
  burst = "fountain",
  side = 1,
  bonus = null,
  bonusTime = -10;
import * as T from "three";
import "@fontsource/fredoka/latin-600.css";
import "@fontsource/fredoka/latin-700.css";
import "@fontsource/nunito/latin-700.css";
import "./style.css";
import replies from "./replies.json";
const pickReply = shuffleBag([...replies.keys()]);
const $ = (s) => document.querySelector(s),
  input = $("textarea"),
  pet = $("#pet"),
  body = document.body;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
let state = "sleep",
  n = 0,
  total = null,
  start = 0,
  jig = -10,
  paper,
  muted = false;
// This visitor's own count: he grows a little with each of their first ten.
try {
  n = Math.max(0, parseInt(localStorage.getItem("eaten")) || 0);
} catch {}
// Everyone's total, so it only ever goes up. The worry itself is never sent.
function updateCount(value) {
  if (!Number.isSafeInteger(value)) return;
  total = Math.max(total ?? 0, value);
  $("#count").textContent = total.toLocaleString("en-GB");
  delete $("#badge").dataset.waiting;
}
async function syncCount(method = "GET") {
  try {
    const res = await fetch("/api/count", {
      method,
      keepalive: method === "POST",
    });
    if (res.ok) updateCount((await res.json()).total);
  } catch {}
}
syncCount();
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) syncCount();
});
const ctx = new AudioContext(),
  gain = ctx.createGain(),
  buffers = {};
gain.connect(ctx.destination);
const voice = (i) => "reply-" + String(i + 1).padStart(2, "0");
const audioReady = Promise.allSettled(
  [
    "crumple",
    "gulp",
    "chew",
    "burp",
    "giggle",
    "sparkle",
    "music",
    ...replies.map((_, i) => voice(i)),
  ].map(async (name) => {
    const response = await fetch("/audio/" + name + ".mp3");
    if (response.ok)
      buffers[name] = await ctx.decodeAudioData(await response.arrayBuffer());
  }),
);
let music;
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
function play(name, rate = 1) {
  if (
    !buffers[name] ||
    (state === "safe" && name !== "music") ||
    (name === "music" && music)
  )
    return;
  const s = ctx.createBufferSource(),
    vol = ctx.createGain();
  s.buffer = buffers[name];
  s.playbackRate.value = rate;
  if (name === "music") {
    music = s;
    s.loop = true;
    vol.gain.value = 0.17;
  }
  s.connect(vol).connect(gain);
  s.start();
}
// Lip movement for each recorded reply, measured the first time it is used.
const tracks = {};
let track = null,
  spokenFrom = 0;
function speak(name) {
  play(name);
  const b = buffers[name];
  if (b)
    tracks[name] ??= mouthTrack(b.getChannelData(0), b.sampleRate);
  track = tracks[name] ?? babble(2.4);
  spokenFrom = performance.now() / 1000 + (ctx.outputLatency || 0);
}
import { setupVoice } from "./voice.js";
let listening = false;
const cancelVoice = setupVoice(input, $("#mic"), $("#status"), ctx, (v) => {
  listening = v;
  volume();
});
function volume() {
  gain.gain.value = listening || muted || state === "safe" ? 0 : 1;
}
$("#sound").onclick = () => {
  muted = !muted;
  volume();
  $("#sound").setAttribute(
    "aria-label",
    muted ? "Turn sound on" : "Mute sound",
  );
  $("#waves").setAttribute(
    "d",
    muted ? "M16 9l6 6m0 -6l-6 6" : "M15 8q4 4 0 8M18 5q7 7 0 14",
  );
};
function createRenderer() {
  try {
    return new T.WebGLRenderer({ antialias: true });
  } catch (error) {
    // Say so, rather than leaving the loading screen up for ever.
    $("#loading span").textContent =
      "Worry Monster can't be drawn in this browser. Please try another one.";
    throw error;
  }
}
const renderer = createRenderer(),
  scene = new T.Scene(),
  cam = new T.PerspectiveCamera(45, 1, 1, 5000);
body.prepend(renderer.domElement);
function texture(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"));
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}
const flat = new T.PlaneGeometry(1, 1);
function plane(map, z) {
  const m = new T.Mesh(
    flat,
    new T.MeshBasicMaterial({
      map,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
    }),
  );
  m.position.z = z;
  scene.add(m);
  return m;
}
import { makeMonster } from "./monster.js";
const {
  root: monster,
  animate,
  light,
  detail,
  ready: monsterReady,
  textures: monsterTextures,
} = makeMonster(scene);
const sparks = makeSparks(scene);
// Only the paper uses these; the monster carries his own night lighting.
scene.add(new T.HemisphereLight(0xe4e6ff, 0x8a7bb4, 1.75));
const lampLight = new T.DirectionalLight(0xffe3bd, 1.75);
lampLight.position.set(3, 4, 7);
scene.add(lampLight);
const bg = plane(
  texture(1, 1, (c) => {
    c.fillStyle = "#26365c";
    c.fillRect(0, 0, 1, 1);
  }),
  -500,
);
const updateRoom = roomEffects(bg, play);
// A wide soft shadow that fades towards the edge of the rug, and tight dark
// ones where fur meets floor.
const soften = texture(128, 128, (c) => {
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (let i = 0; i <= 12; i++) {
    const k = i / 12;
    g.addColorStop(k, `rgba(17,8,30,${(0.96 * (1 - smooth(k)) ** 1.25).toFixed(3)})`);
  }
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
});
const shadow = plane(soften, -1),
  contacts = [0, 1, 2].map(() => plane(soften, -0.5));
[shadow, ...contacts].forEach((m, i) => (m.renderOrder = 2 + i));
let W,
  H,
  X = 0,
  Y = 0;
// Start sharp. A device that cannot keep up gets fewer pixels, then less fur.
const quality = [
  [2, 1],
  [1.6, 0.8],
  [1.25, 0.6],
  [1, 0.4],
];
let grade = 0,
  slow = 0;
function resize() {
  W = body.clientWidth;
  H = body.clientHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio, quality[grade][0]));
  renderer.setSize(W, H);
  cam.aspect = W / H;
  cam.position.z = H / 2 / Math.tan(Math.PI / 8);
  cam.updateProjectionMatrix();
}
onresize = resize;
resize();
let pointer = [0, 0, -99];
onpointermove = (e) => {
  pointer = [
    e.clientX / W - 0.5,
    e.clientY / H - 0.5,
    performance.now() / 1000,
  ];
};
let homeTimer;
function show(next) {
  clearTimeout(homeTimer);
  state = body.dataset.state = next;
  for (const [id, s] of Object.entries({
    wake: "sleep",
    note: "idle",
    done: "happy",
    safe: "safe",
  }))
    $("#" + id).hidden = s !== next;
  pet.disabled = ["eat", "safe"].includes(next);
  pet.setAttribute(
    "aria-label",
    next === "sleep" ? "Tap to wake him" : "Tickle him",
  );
  volume();
}
function wake() {
  ctx.resume();
  show("idle");
  play("music");
}
$("#wake").onclick = wake;
let hatTap = -10,
  bagTap = -10,
  typed = -10;
input.addEventListener("input", () => {
  typed = performance.now() / 1000;
  fitInput(input);
});
pet.onclick = (event) => {
  if (state === "sleep") return wake();
  if (listening || danger(input.value)) return;
  const now = performance.now() / 1000;
  if (now - Math.max(jig, hatTap, bagTap) < 0.42) return;
  const r = pet.getBoundingClientRect();
  side = event.detail
    ? event.clientX < r.left + r.width / 2
      ? -1
      : 1
    : Math.random() < 0.5
      ? -1
      : 1;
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
  jig = now;
  tickle = pickTickle();
  play(
    "giggle",
    { squeak: 1.16, sway: 0.91, hiccups: 1.06, flap: 1.12, shy: 0.96 }[tickle],
  );
  if (tickle === "shy" && !bonus) bonus = "hearts";
  if (tickle === "flap" && !bonus) bonus = "notes";
};
$("#again").onclick = $("#back").onclick = () => {
  show("idle");
  input.focus();
};
// One material for every note: a new one each time would be compiled again,
// which stalls the animation just as he is fed.
const paperMaterial = new T.MeshStandardMaterial({
  map: texture(1, 1, () => {}),
  roughness: 0.95,
  transparent: true,
  vertexColors: true,
  side: T.DoubleSide,
});
let events = [],
  origin;
$("#feed").onclick = () => {
  cancelVoice();
  bonus = null;
  jig = hatTap = bagTap = -10;
  const text = input.value.trim();
  if (!text) return input.focus();
  input.value = "";
  fitInput(input);
  if (danger(text)) {
    show("safe");
    return;
  }
  const r = $("#note").getBoundingClientRect();
  origin = H / 2 - r.y - r.height / 2;
  paper = new T.Mesh(new T.PlaneGeometry(1, 1, 32, 32), paperMaterial);
  paperMaterial.map = texture(840, 300, (c) => {
    c.fillStyle = "#fff9e9";
    c.fillRect(0, 0, 840, 300);
    c.fillStyle = "#e7dece";
    for (let y = 58; y < 300; y += 46) c.fillRect(0, y, 840, 2);
    c.font = "bold 34px Nunito";
    c.fillStyle = "#483452";
    Array.from(text.replace(/\s/g, " "))
      .join("")
      .match(/\S{34}|.{1,34}(?=\s|$)/gu)
      .forEach((l, i) => c.fillText(l.trim(), 30, 50 + i * 46, 780));
  });
  scene.add(paper);
  paper.renderOrder = 30;
  paper.noteHeight = r.height;
  paper.frustumCulled = false;
  const a = paper.geometry.attributes.position;
  paper.geometry.setAttribute(
    "color",
    new T.BufferAttribute(new Float32Array(a.count * 3).fill(1), 3),
  );
  paper.rest = a.array.slice();
  paper.ball = Array.from(paper.rest, (_, i) => {
    let j = i - (i % 3),
      u = paper.rest[j] * 6.28,
      v = paper.rest[j + 1] * 3.14;
    return (
      (0.44 + Math.random() * 0.12) *
      [Math.sin(u) * Math.cos(v), Math.sin(v), Math.cos(u) * Math.cos(v)][i % 3]
    );
  });
  meal = pickMeal();
  burst = pickBurst();
  side = Math.random() < 0.5 ? -1 : 1;
  crumbs.forEach(scatter);
  confetti.forEach(scatter);
  start = performance.now() / 1000;
  show("eat");
  events = [
    [0.3, "crumple"],
    [1.25, "gulp"],
    [1.4, "chew"],
    [3.7, "burp"],
    [4.35, "sparkle"],
  ];
};
function finish() {
  n++;
  try {
    localStorage.setItem("eaten", n);
  } catch {}
  if (total !== null) updateCount(total + 1);
  syncCount("POST");
  if (!reduced.matches)
    $("#count").animate(
      [
        { transform: "scale(.7)" },
        { transform: "translateY(-5px) scale(1.24)" },
        { transform: "scale(.94)" },
        { transform: "none" },
      ],
      { duration: 530, easing: "ease-out" },
    );
  const last = pickReply();
  $("p").textContent = replies[last];

  show("happy");
  speak(voice(last));
  homeTimer = setTimeout(
    () => {
      if (state === "happy") {
        hatTap = bagTap = jig = -10;
        bonus = null;
        show("idle");
      }
    },
    Math.max(3000, (buffers[voice(last)]?.duration || 0) * 1000 + 80),
  );
}
const scatter = (bit) => {
  bit.x = Math.random();
  bit.y = Math.random();
  return bit;
};
const several = (n) => Array.from({ length: n }, () => scatter({}));
const dust = several(26),
  crumbs = several(20),
  confetti = several(22);
let placed = "",
  base = 0,
  size = 0,
  last = 0,
  mood = { lamp: 1, moon: 1, dim: 1 };

// Loose things in the air. Positions are in body lengths from the seat.
function decorate({ t, u, still, phase, guest, props, mouth }) {
  const put = (kind, x, y, s, ...rest) =>
    sparks.add(kind, x * size, base + y * size, s * size, ...rest);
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
  for (const p of props ?? [])
    put(p.symbol, p.x, p.y, p.size * 1.25, p.opacity, -p.rotation);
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
  if (!still && state === "eat" && b > 0) {
    // The burp itself: a ring, a warm breath, then whatever the worry became.
    const ring = b / 0.5;
    if (ring < 1)
      put("ring", mx, my, 0.18 + 0.95 * (1 - (1 - ring) ** 2), 0.75 * (1 - ring) ** 1.4);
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
    confetti.forEach(({ x, y }, i) => {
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
          r *
            (13 * Math.cos(angle) -
              5 * Math.cos(2 * angle) -
              2 * Math.cos(3 * angle) -
              Math.cos(4 * angle)) +
          f * 0.24;
      } else if (burst === "halo") {
        px = 0.5 * out * Math.cos(angle + f * 0.8);
        py = 0.32 * out + 0.13 * out * Math.sin(angle + f * 0.8);
      } else if (burst === "spiral") {
        const k = out * (0.35 + (0.65 * i) / confetti.length);
        px = 0.56 * k * Math.cos(angle * 2 + f * 5);
        py = 0.22 * out + 0.4 * k * Math.sin(angle * 2 + f * 5);
      }
      const kind =
        burst === "heart" || i % 3 === 0 ? "heart" : i % 3 === 1 ? "star" : "twinkle";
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

function fold(u, f, still, trackX, trackY, mouth) {
  const lift = still ? 0 : smooth(u / 0.34),
    k = still ? 0 : smooth((u - 0.3) / 0.5);
  const fold = Math.sin(k * Math.PI);
  const a = paper.geometry.attributes.position;
  const w = W * 0.94 * (1 - 0.27 * lift),
    diameter = Math.min(78, size * 0.25);
  for (let i = 0; i < a.count; i++) {
    const j = i * 3,
      x = paper.rest[j],
      y = paper.rest[j + 1];
    const gather = smooth((k - 0.12 + 0.24 * Math.abs(x)) / 0.88);
    const radius = Math.hypot(
      paper.ball[j],
      paper.ball[j + 1],
      paper.ball[j + 2],
    );
    const shade = 1 - gather * Math.max(0, 0.56 - radius) * 4;
    paper.geometry.attributes.color.setXYZ(
      i,
      shade,
      shade,
      shade + 0.07 * gather,
    );
    const ridge = Math.abs(Math.sin(x * 10 + y * 2)) * fold;
    // The free corners lag and curl as the sheet is picked up.
    const curl = Math.sin(Math.PI * clamp(u / 0.42)) * (still ? 0 : 1);
    const sheet = [
      x * w * (1 - 0.46 * fold),
      y * paper.noteHeight * (1 - 0.2 * fold) - curl * 34 * x * x,
      ridge * 31 + lift * 16 * (x * x + y * y) + curl * 26 * Math.sin(x * 5 + u * 9),
    ];
    for (let h = 0; h < 3; h++)
      a.array[j + h] =
        sheet[h] * (1 - gather) + diameter * paper.ball[j + h] * gather;
  }
  a.needsUpdate = true;
  paper.geometry.attributes.color.needsUpdate = true;
  paper.geometry.computeVertexNormals();
  const bite = smooth((f - 0.83) / 0.17),
    arc = Math.sin(Math.PI * f);
  const launch = origin + lift * 46 - 18 * k;
  const z = still ? 3 : 25 + arc * 44;
  const projection = 1 - z / cam.position.z;
  // Falls into shadow and shrinks away as it passes the teeth.
  paper.material.color.setScalar(1 - 0.72 * bite);
  paper.scale.setScalar((1 - 0.86 * bite) * projection);
  paper.material.opacity = 1 - smooth((f - 0.95) / 0.05);
  paper.position.set(
    projection *
      (size * ((still ? 0 : trackX) - 0.065 * fold) + mouth[0] * size * f),
    projection *
      (launch * (1 - f) +
        (base + mouth[1] * size) * f +
        (still ? 0 : trackY * size)),
    z,
  );
  paper.rotation.set(
    lift * 0.22 + f * 4.2,
    k * 2.4 + f * 3,
    -lift * 0.07 + fold * 0.26 - side * f * (meal === "zigzag" ? 8 : 4.8),
  );
}
function tossPaper() {
  scene.remove(paper);
  paper.geometry.dispose();
  paper.material.map.dispose();
  paper = null;
}

function watchSpeed(dt) {
  // Average over real frames only; a hidden tab says nothing about speed.
  if (dt <= 0 || dt > 0.2 || grade === quality.length - 1) return;
  slow = approach(slow, dt, 0.8, dt);
  if (slow > 1 / 38) {
    grade++;
    slow = 0;
    detail(quality[grade][1]);
    resize();
  }
}

function drawFrame(ms) {
  const still = reduced.matches,
    t = ms / 1000,
    u = state === "eat" ? t - start : -1;
  const elapsed = Math.max(0, t - last),
    dt = Math.min(0.1, elapsed);
  last = t;
  watchSpeed(elapsed);
  while (events.length && events[0][0] <= u) {
    const [due, name] = events.shift();
    // Coming back to a hidden tab: don't play every missed sound at once.
    if (u - due > 0.6) continue;
    play(
      name,
      name === "burp"
        ? { fountain: 1, heart: 1.14, spiral: 0.89, halo: 1.06 }[burst]
        : name === "gulp"
          ? 0.94 + 0.17 * Math.random()
          : 1,
    );
  }
  if (u >= 5) finish();
  if (still || listening || state === "safe" || t - typed < 0.25) bonus = null;
  const guest = bonus === "visitor" ? visitor(t - bonusTime) : null;
  const phase = chewPhase(meal, u);
  const thrown = still ? 0 : clamp((u - 0.8) / 0.6);
  const [trackX, trackY] = flight(meal, thrown, side);

  const sleeping = state === "sleep";
  const floor = sleeping
    ? H * 0.79
    : state === "happy" || state === "safe"
      ? Math.min(H * 0.76, H * 0.91 - 188)
      : Math.min(H * 0.795, H * 0.95 - 134);
  const target =
    Math.min(
      W * 0.795,
      (floor - H * (H < 620 && !sleeping ? 0.13 : 0.23)) * 0.77,
      450,
    ) *
    (1 + 0.03 * Math.min(n, 10));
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
    phase,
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
  });
  light(mood);
  const {
    standing = 0,
    hop = 0,
    sway = 0,
    squash = 0,
    mouth = [0, 0.54],
  } = monster.userData;
  monster.scale.setScalar(size / 100);
  monster.position.y = base;
  // Shadows spread as he sinks into the rug and let go when he hops.
  const air = 1 / (1 + hop * 9);
  shadow.position.set(sway * size * 0.25, base + size * 0.035, -1);
  shadow.scale.set(size * (1.32 - 0.24 * standing - squash) * (0.8 + 0.2 * air), size * 0.29, 1);
  shadow.material.opacity = 0.86 * (0.45 + 0.55 * air);
  contacts.forEach((m, i) => {
    const d = [-1, 1, 0][i];
    m.position.set(
      d * size * (0.205 - standing * 0.075) + sway * size * 0.1,
      base + size * (d ? 0.006 : 0.024),
      -0.5,
    );
    m.scale.set(
      size * (d ? 0.4 - 0.08 * standing : 0.74 * (1 - standing)) * (1 - squash * 0.6) + 0.01,
      size * (d ? 0.085 : 0.13),
      1,
    );
    m.material.opacity = air ** 2;
  });
  const petBox = size.toFixed(1) + "px",
    petTop = (H / 2 - base - size).toFixed(1) + "px";
  if (petBox + petTop !== placed) {
    placed = petBox + petTop;
    Object.assign(pet.style, { width: petBox, height: petBox, top: petTop });
  }
  // The rug centre sits 86% down the original room. Project it to the seat.
  const depth = 1 + 500 / cam.position.z;
  const roomHeight = (H / 2 - base + 14) / 0.86;
  bg.scale.set(
    Math.max(W + 32, (roomHeight * 16) / 9) * depth,
    roomHeight * 2 * depth,
    1,
  );
  bg.position.y = (H / 2 + 14 - roomHeight) * depth;
  const shake = still || u < 3.7 ? 0 : 6 * Math.exp(-(u - 3.7) * 6);
  cam.position.x = shake * Math.sin(t * 71);
  cam.position.y = shake * Math.cos(t * 83);
  if (paper) {
    if (u >= 1.4) tossPaper();
    else fold(u, thrown, still, trackX, trackY, mouth);
  }
  decorate({ t, u, still, phase, guest, props, mouth });
  mood = updateRoom({
    petSize: size,
    W,
    H,
    cam,
    t,
    still,
    blocked: state === "safe" || listening || state === "eat",
    quiet: t - typed < 1.6,
  });
  renderer.render(scene, cam);
}
async function loadRoom() {
  const [room, floor] = await Promise.all(
    ["room", "floor"].map(async (name) => {
      const img = new Image();
      img.src = "/img/" + name + ".webp";
      await img.decode().catch(() => {});
      return img;
    }),
  );
  const { naturalWidth: w, naturalHeight: h } = room;
  if (!w) return;
  bg.material.map = texture(w, 2 * h, (c) => {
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
  });
}
async function startApp() {
  const loading = $("#loading");
  const retry = setTimeout(() => {
    loading.querySelector("span").textContent = "Still loading…";
    const button = document.createElement("button");
    button.textContent = "Try again";
    button.onclick = () => location.reload();
    loading.append(button);
  }, 15000);
  const logo = $("h1 img");
  await Promise.allSettled([
    monsterReady,
    loadRoom(),
    cloudReady,
    audioReady,
    logo.decode().catch(() => {
      $("h1").textContent = "Worry Monster";
    }),
    document.fonts.load("600 20px Fredoka"),
    document.fonts.load("700 16px Nunito"),
  ]);
  await document.fonts.ready;
  // Draw the sleeping pose behind the splash before revealing any controls.
  resize();
  // Send him and the note to the graphics card now, so the first yawn or feed
  // doesn't stutter.
  for (const map of [...monsterTextures, ...sparks.textures])
    renderer.initTexture(map);
  const sample = new T.Mesh(new T.PlaneGeometry(1, 1), paperMaterial);
  sample.geometry.setAttribute(
    "color",
    new T.BufferAttribute(new Float32Array(12).fill(1), 3),
  );
  scene.add(sample);
  renderer.compile(scene, cam);
  scene.remove(sample);
  sample.geometry.dispose();
  drawFrame(performance.now());
  clearTimeout(retry);
  delete body.dataset.loading;
  loading.remove();
  play("music");
  // Fast screens (120Hz and up) gain nothing here but a warm phone.
  let drawn = 0;
  renderer.setAnimationLoop((ms) => {
    if (ms - drawn < 10) return;
    drawn = ms;
    drawFrame(ms);
  });
}
startApp();

const help = $("#help"),
  wrap = $("#helpWrap");
let pinned = false;
function describe(show, sticky = false) {
  pinned = sticky;
  $("#about").hidden = !show;
  help.setAttribute("aria-expanded", String(show));
}
wrap.onpointerenter = (e) => {
  if (e.pointerType === "mouse" && !pinned) describe(true);
};
wrap.onpointerleave = () => {
  if (!pinned && !help.matches(":focus-visible")) describe(false);
};
help.onfocus = () => {
  if (help.matches(":focus-visible")) describe(true);
};
help.onblur = () => describe(false);
help.onclick = () => describe(!pinned, !pinned);
document.addEventListener("pointerdown", (e) => {
  if (!wrap.contains(e.target)) describe(false);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") describe(false);
});
