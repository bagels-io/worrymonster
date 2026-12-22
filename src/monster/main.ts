// The whole scene: importing this module starts it (see src/components/start-monster.tsx).
// It takes over the markup in src/app/page.tsx, so it only ever runs in the browser.
import * as T from "three";
import { danger } from "./danger";
import { fitInput } from "./fit";
import { drawProps } from "./idle";
import { makeMonster } from "./monster";
import replies from "./replies.json";
import { cloudReady, roomEffects } from "./room";
import {
  bursts,
  chewPhase,
  flight,
  meals,
  shuffleBag,
  tickles,
  visitor,
  type Burst,
  type Meal,
  type Tickle,
} from "./surprises";
import { setupVoice } from "./voice";

type State = "sleep" | "idle" | "eat" | "happy" | "safe";
type Bonus = "visitor" | "hearts" | "notes" | null;
const sounds = ["crumple", "gulp", "chew", "burp", "giggle", "sparkle", "music"] as const;
type Reply = `reply-${string}`;
export type Sound = (typeof sounds)[number] | Reply;
type Paper = {
  mesh: T.Mesh<T.PlaneGeometry, T.MeshStandardMaterial>;
  noteHeight: number;
  rest: Float32Array;
  ball: number[];
};

const pickTickle = shuffleBag(tickles),
  pickMeal = shuffleBag(meals),
  pickBurst = shuffleBag(bursts);
const pickBonus = shuffleBag<Bonus>(["visitor", "hearts", "notes", null, null, null, null]);
let tickle: Tickle = "squeak",
  meal: Meal = "bank",
  burst: Burst = "fountain",
  side = 1,
  bonus: Bonus = null,
  bonusTime = -10;
const pickReply = shuffleBag([...replies.keys()]);
const $ = <E extends Element = HTMLElement>(s: string) => document.querySelector<E>(s)!,
  app = $("#app"),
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
  pose: Parameters<typeof animate>[0] | "" = "",
  cut = -1,
  paper: Paper | null = null,
  muted = false;
// This visitor's own count: he grows a little with each of their first ten.
try {
  n = Math.max(0, parseInt(localStorage.getItem("eaten") ?? "") || 0);
} catch {}
// Everyone's total, so it only ever goes up. The worry itself is never sent.
function updateCount(value: number) {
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
  buffers: Partial<Record<Sound, AudioBuffer>> = {};
gain.connect(ctx.destination);
const voice = (i: number): Reply => `reply-${String(i + 1).padStart(2, "0")}`;
const audioReady = Promise.allSettled(
  [...sounds, ...replies.map((_, i) => voice(i))].map(async (name) => {
    const response = await fetch("/audio/" + name + ".mp3");
    if (response.ok) buffers[name] = await ctx.decodeAudioData(await response.arrayBuffer());
  }),
);
let music: AudioBufferSourceNode | undefined;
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
  if (!buffer || (state === "safe" && name !== "music") || (name === "music" && music)) return;
  const s = ctx.createBufferSource(),
    vol = ctx.createGain();
  s.buffer = buffer;
  s.playbackRate.value = rate;
  if (name === "music") {
    music = s;
    s.loop = true;
    vol.gain.value = 0.17;
  }
  s.connect(vol).connect(gain);
  s.start();
}
let listening = false;
const cancelVoice = setupVoice(input, $<HTMLButtonElement>("#mic"), $<HTMLOutputElement>("#status"), ctx, (v) => {
  listening = v;
  volume();
});
function volume() {
  gain.gain.value = listening || muted || state === "safe" ? 0 : 1;
}
$("#sound").onclick = () => {
  muted = !muted;
  volume();
  $("#sound").setAttribute("aria-label", muted ? "Turn sound on" : "Mute sound");
  $("#waves").setAttribute("d", muted ? "M16 9l6 6m0 -6l-6 6" : "M15 8q4 4 0 8M18 5q7 7 0 14");
};
function createRenderer() {
  try {
    return new T.WebGLRenderer({ antialias: true });
  } catch (error) {
    // Say so, rather than leaving the loading screen up for ever.
    $("#loading span").textContent = "Worry Monster can't be drawn in this browser. Please try another one.";
    throw error;
  }
}
const renderer = createRenderer(),
  scene = new T.Scene(),
  cam = new T.PerspectiveCamera(45, 1, 1, 5000);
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
const flat = new T.PlaneGeometry(1, 1);
function plane(map: T.Texture | null, z: number) {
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
  if (z > 0) m.renderOrder = 5; // after the monster's soft edges
  scene.add(m);
  return m;
}
const { root: monster, animate, ready: monsterReady, textures: monsterTextures } = makeMonster(scene);
const bg = plane(
  texture(1, 1, (c) => {
    c.fillStyle = "#26365c";
    c.fillRect(0, 0, 1, 1);
  }),
  -500,
);
const updateRoom = roomEffects(app, bg, play);
const shadow = plane(
  texture(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "#15091af5");
    g.addColorStop(1, "transparent");
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  }),
  -1,
);

const contacts = [plane(shadow.material.map, -0.5), plane(shadow.material.map, -0.5)];
let W = 1,
  H = 1,
  X = 0,
  Y = 0;
function resize() {
  W = app.clientWidth;
  H = app.clientHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(W, H);
  cam.aspect = W / H;
  cam.position.z = H / 2 / Math.tan(Math.PI / 8);
  cam.updateProjectionMatrix();
}
onresize = resize;
resize();
onpointermove = (e) => {
  X = e.clientX / W - 0.5;
  Y = e.clientY / H - 0.5;
};
let homeTimer: ReturnType<typeof setTimeout> | undefined;
function show(next: State) {
  clearTimeout(homeTimer);
  state = next;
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
  jig = now;
  tickle = pickTickle();
  play("giggle", { squeak: 1.16, sway: 0.91, hiccups: 1.06, flap: 1.12, shy: 0.96 }[tickle]);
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
  flatShading: true,
  vertexColors: true,
  side: T.DoubleSide,
});
let events: [number, Sound][] = [],
  origin = 0;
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
  const mesh = new T.Mesh(new T.PlaneGeometry(1, 1, 32, 32), paperMaterial);
  paperMaterial.map = texture(840, 300, (c) => {
    c.fillStyle = "#fff9e9";
    c.fillRect(0, 0, 840, 300);
    c.fillStyle = "#e7dece";
    for (let y = 58; y < 300; y += 46) c.fillRect(0, y, 840, 2);
    c.font = "bold 34px " + font("nunito");
    c.fillStyle = "#483452";
    Array.from(text.replace(/\s/g, " "))
      .join("")
      .match(/\S{34}|.{1,34}(?=\s|$)/gu)!
      .forEach((l, i) => c.fillText(l.trim(), 30, 50 + i * 46, 780));
  });
  scene.add(mesh);
  mesh.frustumCulled = false;
  const a = mesh.geometry.attributes.position;
  mesh.geometry.setAttribute("color", new T.BufferAttribute(new Float32Array(a.count * 3).fill(1), 3));
  const rest = Float32Array.from(a.array);
  const ball = Array.from(rest, (_, i) => {
    const j = i - (i % 3),
      u = rest[j] * 6.28,
      v = rest[j + 1] * 3.14;
    return (0.44 + Math.random() * 0.12) * [Math.sin(u) * Math.cos(v), Math.sin(v), Math.cos(u) * Math.cos(v)][i % 3];
  });
  paper = { mesh, rest, ball, noteHeight: r.height };
  meal = pickMeal();
  burst = pickBurst();
  side = Math.random() < 0.5 ? -1 : 1;
  bits.slice(20).forEach((bit) => {
    bit.x = Math.random();
    bit.y = Math.random();
  });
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
    localStorage.setItem("eaten", String(n));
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
  play(voice(last));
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
const rand = Math.random,
  clamp = (x: number) => Math.min(1, Math.max(0, x));
const symbols = new Map<string, T.Texture>();
function symbol(text: string, color: string, font: string, x: number, y: number, align: CanvasTextAlign = "start") {
  const key = text + color;
  let map = symbols.get(key);
  if (!map) {
    map = texture(64, 64, (c) => {
      c.fillStyle = color;
      c.font = font;
      c.textAlign = align;
      c.fillText(text, x, y);
    });
    symbols.set(key, map);
  }
  return map;
}
const bits = Array.from({ length: 58 }, (_, i) => {
  const m = plane(
    symbol(
      i < 20 ? "•" : i < 40 ? "▪" : i % 2 ? "♥" : "★",
      i < 40 ? "#fff6cd" : ["#ff9bba", "#ffe581", "#95e7eb"][i % 3],
      "56px Arial",
      3,
      50,
    ),
    5,
  );
  return { m, x: rand(), y: rand() };
});
// Shared, locally drawn textures for the occasional extra reaction.
const idleLayer = plane(
  texture(640, 640, () => {}),
  14,
);
idleLayer.material.map!.generateMipmaps = false;
idleLayer.material.map!.minFilter = T.LinearFilter;
const butterfly = plane(
  texture(128, 128, (c) => {
    const light = c.createRadialGradient(64, 64, 2, 64, 64, 63);
    light.addColorStop(0, "#fff8af");
    light.addColorStop(1, "#ffbd4600");
    c.fillStyle = light;
    c.fillRect(0, 0, 128, 128);
    for (const d of [-1, 1]) {
      c.fillStyle = "#fff6cf";
      c.beginPath();
      c.ellipse(64 + d * 13, 53, 9, 17, d * 0.7, 0, 7);
      c.fill();
      c.fillStyle = "#ffc663";
      c.beginPath();
      c.ellipse(64 + d * 10, 70, 7, 11, -d * 0.75, 0, 7);
      c.fill();
    }
    c.fillStyle = "#824536";
    c.beginPath();
    c.ellipse(64, 63, 3, 12, 0, 0, 7);
    c.fill();
  }),
  10,
);
const extras = Array.from({ length: 8 }, (_, i) =>
  plane(symbol(i < 4 ? "♥" : "♪", i < 4 ? "#ff9bb2" : "#ffdf94", "bold 48px Arial", 32, 48, "center"), 10),
);
let placed = "",
  base = 0,
  size = 0;
function drawFrame(ms: number) {
  const still = reduced.matches,
    t = ms / 1000,
    u = state === "eat" ? t - start : -1;
  while (events.length && events[0][0] <= u) {
    const [due, name] = events.shift()!;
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
  if (u >= 4.7) finish();
  const next: Parameters<typeof animate>[0] =
    state === "eat"
      ? u < 0.8
        ? "idle"
        : u < 1.4
          ? "open"
          : u < 3.7
            ? "chew"
            : "burp"
      : state === "safe"
        ? "idle"
        : state;
  if (next !== pose) {
    cut = t;
    pose = next;
  }
  if (still || listening || state === "safe" || t - typed < 0.25) bonus = null;
  const guest = bonus === "visitor" ? visitor(t - bonusTime) : null;
  const phase = chewPhase(meal, u);
  const [trackX, trackY] = flight(meal, still ? 0 : clamp((u - 0.8) / 0.6), side);
  const props = animate(pose, t, u, X, Y, still || state === "safe" || (u >= 3.2 && u < 3.7), jig, {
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
    typing: typed > jig && t - typed < 1.6,
    listening,
  });
  const sleeping = state === "sleep",
    pause = u >= 3.2 && u < 3.7;
  const floor = sleeping
    ? H * 0.79
    : state === "happy" || state === "safe"
      ? Math.min(H * 0.76, H * 0.91 - 188)
      : Math.min(H * 0.795, H * 0.95 - 134);
  const target =
    Math.min(W * 0.795, (floor - H * (H < 620 && !sleeping ? 0.13 : 0.23)) * 0.77, 450) * (1 + 0.03 * Math.min(n, 10));
  const ease = still || !size ? 1 : 0.15;
  size += (target - size) * ease;
  base += (H / 2 - floor - base) * ease;
  const mouth = base + size * 0.55;
  const bounce = u >= 1.4 && u < 3.2 ? 0.075 * Math.sin(phase * 2 * Math.PI) : 0;
  const s =
    still || pause
      ? 0
      : bounce +
        0.019 * Math.sin(t * 2) +
        0.025 * Math.sin((t - jig) * 27) * clamp(1 - (t - jig)) -
        0.12 * Math.sin(Math.PI * clamp((t - cut) * 10));
  monster.scale.set((size * (1 - s * 0.6)) / 100, (size * (1 + s)) / 100, size / 100);
  // Keep both soles planted. Correct for their depth in perspective instead
  // of rotating the entire character around the centre of the rug.
  const standing = monster.userData.standing || 0;
  const soleDepth = -size * 0.14;
  monster.position.y = base + (base - cam.position.y) * (-soleDepth / cam.position.z) - size * 0.013;
  const depthOffset = -0.37 * size;
  const spread = 1 - depthOffset / cam.position.z;
  shadow.position.z = depthOffset;
  shadow.position.y = (base + size * 0.015) * spread;
  shadow.scale.set(size * (1.22 - 0.2 * standing) * spread, size * 0.27 * spread, 1);
  contacts.forEach((m, i) => {
    m.position.set(
      (i ? 1 : -1) * size * spread * (0.206 - standing * 0.05) * (1 - s * 0.6),
      (base + size * 0.006) * spread,
      depthOffset + 1,
    );
    m.scale.set(size * 0.4, size * 0.085, 1);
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
  bg.scale.set(Math.max(W + 32, (roomHeight * 16) / 9) * depth, roomHeight * 2 * depth, 1);
  bg.position.y = (H / 2 + 14 - roomHeight) * depth;
  const shake = still ? 0 : clamp(1 - (u - 3.7) * 3) * (u >= 3.7 ? 9 : 0);
  cam.position.x = shake * Math.sin(t * 100);
  cam.position.y = shake * Math.cos(t * 120);
  if (paper) {
    const { mesh } = paper;
    if (u >= 1.4) {
      scene.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.map?.dispose();
      paper = null;
    } else {
      const smooth = (q: number) => clamp(q) ** 2 * (3 - 2 * clamp(q));
      const lift = still ? 0 : smooth(u / 0.34),
        k = still ? 0 : smooth((u - 0.3) / 0.5),
        f = still ? 0 : clamp((u - 0.8) / 0.6);
      const fold = Math.sin(k * Math.PI);
      const a = mesh.geometry.attributes.position;
      const w = W * 0.94 * (1 - 0.27 * lift),
        diameter = Math.min(72, size * 0.24);
      for (let i = 0; i < a.count; i++) {
        const j = i * 3,
          x = paper.rest[j],
          y = paper.rest[j + 1];
        const gather = smooth((k - 0.12 + 0.24 * Math.abs(x)) / 0.88);
        const radius = Math.hypot(paper.ball[j], paper.ball[j + 1], paper.ball[j + 2]);
        const shade = 1 - gather * Math.max(0, 0.56 - radius) * 4;
        mesh.geometry.attributes.color.setXYZ(i, shade, shade, shade + 0.07 * gather);
        const ridge = Math.abs(Math.sin(x * 10 + y * 2)) * fold;
        const sheet = [
          x * w * (1 - 0.46 * fold),
          y * paper.noteHeight * (1 - 0.2 * fold),
          ridge * 31 + lift * 16 * (x * x + y * y),
        ];
        for (let h = 0; h < 3; h++) a.array[j + h] = sheet[h] * (1 - gather) + diameter * paper.ball[j + h] * gather;
      }
      a.needsUpdate = true;
      mesh.geometry.attributes.color.needsUpdate = true;
      mesh.geometry.computeVertexNormals();
      const bite = smooth((f - 0.8) / 0.2),
        arc = Math.sin(Math.PI * f);
      const launch = origin + lift * 46 - 18 * k;
      const z = still ? 3 : 25 + arc * 44;
      const projection = 1 - z / cam.position.z;
      mesh.scale.setScalar((1 - bite) * projection);
      mesh.position.set(
        projection * size * ((still ? 0 : trackX) - 0.065 * fold),
        projection * (launch * (1 - f) + mouth * f + (still ? 0 : trackY * size)),
        z,
      );
      mesh.rotation.set(
        lift * 0.22 + f * 4.2,
        k * 2.4 + f * 3,
        -lift * 0.07 + fold * 0.26 - side * f * (meal === "zigzag" ? 8 : 4.8),
      );
    }
  }
  idleLayer.visible = !!props?.length;
  if (props?.length) {
    const map = idleLayer.material.map as T.CanvasTexture;
    drawProps(map.image.getContext("2d")!, props);
    map.needsUpdate = true;
    idleLayer.position.y = base + (size * 248) / 480;
    idleLayer.scale.setScalar((size * 640) / 480);
  }
  butterfly.visible = !!guest;
  if (guest) {
    butterfly.position.set(guest.x * size, base + guest.y * size, 10);
    butterfly.scale.set(guest.scale * (50 + 26 * Math.cos(t * 30)), guest.scale * 72, 1);
    butterfly.rotation.z = 0.42 * Math.sin(t * 6);
  }
  extras.forEach((m, i) => {
    const j = i % 4,
      f = (t - bonusTime - 0.16 - j * 0.15) / 1.07;
    m.visible = bonus === (i < 4 ? "hearts" : "notes") && f > 0 && f < 1;
    if (!m.visible) return;
    m.position.set((j % 2 ? 1 : -1) * size * (0.27 + 0.11 * Math.sin(f * 4 + j)), base + size * (0.62 + 0.55 * f), 10);
    m.scale.setScalar((26 + j * 4) * Math.sin(Math.PI * f) ** 0.45);
    m.rotation.z = 0.25 * Math.sin(f * 6 + j);
  });
  bits.forEach(({ m, x, y }, i) => {
    const dust = i < 20,
      crumb = i < 40;
    const f = dust ? (y + t * 0.035) % 1 : crumb ? phase - Math.floor((i - 20) / 4) : (u - 3.7 - 0.15 * x) / 0.84;
    m.visible = !still && !pause && state !== "safe" && (dust || u >= 1.4) && f >= 0 && f < 1;
    if (!m.visible) return;
    m.position.set(
      dust ? (x - 0.5) * W : (x - 0.5) * size * f * 1.6,
      dust ? (f - 0.5) * H : mouth + size * f * (crumb ? y * 0.5 - f * 0.6 : y + 0.25 - f * 0.4),
      5,
    );
    if (!crumb) {
      const angle = ((i - 40) * 2 * Math.PI) / 18;
      if (burst === "heart") {
        const r = 0.029 * size * Math.min(1, f * 2.1);
        m.position.x = r * 16 * Math.sin(angle) ** 3;
        m.position.y =
          mouth +
          r * (13 * Math.cos(angle) - 5 * Math.cos(2 * angle) - 2 * Math.cos(3 * angle) - Math.cos(4 * angle)) +
          size * f * 0.35;
      } else if (burst === "halo") {
        m.position.x = size * 0.46 * f * Math.cos(angle);
        m.position.y = mouth + size * f * (0.62 + 0.16 * Math.sin(angle));
      } else if (burst === "spiral") {
        m.position.x = size * f * 0.5 * Math.cos(angle + f * 5);
        m.position.y = mouth + size * f * (0.54 + 0.45 * Math.sin(angle + f * 5));
      }
    }
    m.material.opacity = dust ? 0.45 * Math.sin(f * Math.PI) : 1 - f * f;
    m.scale.setScalar(dust ? 10 + x * 10 : crumb ? 22 : 16 + y * 22);
    m.rotation.z = !crumb && burst === "heart" ? 0 : x * f * 6;
  });
  updateRoom({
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
  const room = new Image();
  room.src = "/img/room.webp";
  await room.decode();

  const { width: w, height: h } = room;
  bg.material.map = texture(w, 2 * h, (c) => {
    // Extend the foreground beneath the controls, leaving the rug undistorted.
    c.drawImage(room, 0, 0);
    c.drawImage(room, 0, h - 4, w, 4, 0, h, w, h);
    // Soften by shrinking and stretching: Safari has no canvas blur filter.
    const soft = document.createElement("canvas");
    soft.width = Math.round(w / 24);
    soft.height = 1;
    const s = soft.getContext("2d")!;
    s.imageSmoothingQuality = "high";
    s.drawImage(room, 0, h - 8, w, 8, 0, 0, soft.width, 1);
    c.imageSmoothingQuality = "high";
    c.drawImage(soft, -16, h, w + 32, h);
    const shade = c.createLinearGradient(0, h * 0.94, 0, h * 1.35);
    shade.addColorStop(0, "#21152600");
    shade.addColorStop(1, "#211526");
    c.fillStyle = shade;
    c.fillRect(0, 0, w, 2 * h);
  });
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
  const logo = $<HTMLImageElement>("h1 img");
  await Promise.allSettled([
    monsterReady,
    loadRoom(),
    cloudReady,
    audioReady,
    logo.decode().catch(() => {
      $("h1").textContent = "Worry Monster";
    }),
    document.fonts.load("600 20px " + font("fredoka")),
    document.fonts.load("700 16px " + font("nunito")),
  ]);
  await document.fonts.ready;
  // Draw the sleeping pose behind the splash before revealing any controls.
  resize();
  // Send every expression and the note to the graphics card now, so the first
  // smile, yawn or feed doesn't stutter.
  for (const map of [...monsterTextures, ...symbols.values()]) renderer.initTexture(map);
  const sample = new T.Mesh(new T.PlaneGeometry(1, 1), paperMaterial);
  sample.geometry.setAttribute("color", new T.BufferAttribute(new Float32Array(12).fill(1), 3));
  scene.add(sample);
  renderer.compile(scene, cam);
  scene.remove(sample);
  sample.geometry.dispose();
  drawFrame(performance.now());
  clearTimeout(retry);
  delete app.dataset.loading;
  // Hidden, not removed: React put it there.
  loading.hidden = true;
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
function describe(show: boolean, sticky = false) {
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
  if (!wrap.contains(e.target as Node)) describe(false);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") describe(false);
});
