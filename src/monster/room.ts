import { asset } from "@/lib/asset";
import * as T from "three";
import { panes, type Backdrop } from "./backdrop";
import { season } from "./magic";
import type { Sound } from "./main";
import { outside } from "./seasons";

// Coordinates use the artwork's 900-unit design width. The overlay shares
// the room plane's transform, including the extension below the floor.
const bulbs = [
  [322, 73],
  [332, 100],
  [332, 126],
  [330, 150],
  [332, 183],
  [332, 213],
  [326, 243],
  [325, 267],
  [487, 93],
  [489, 114],
  [490, 137],
  [488, 158],
  [489, 180],
  [487, 199],
  [492, 221],
  [505, 240],
  [523, 239],
  [542, 229],
  [556, 244],
  [572, 240],
  [589, 235],
  [608, 235],
  [625, 246],
  [645, 259],
  [669, 263],
  [692, 257],
  [716, 246],
  [740, 234],
  [764, 244],
  [792, 256],
  [825, 265],
  [860, 254],
  [888, 234],
];
// Clouds drift behind each window, clipped by the frame and curtains:
// centre x at rest, y, scale and speed in design units per second.
const windows = [
  {
    left: 93,
    clouds: [
      [108, 140, 0.68, 2.6],
      [186, 200, 0.8, 3.4],
      [84, 211, 0.6, 2.1],
    ],
  },
  {
    left: 356,
    clouds: [
      [370, 150, 0.62, 2.4],
      [440, 203, 0.76, 3.1],
      [352, 213, 0.58, 2.2],
    ],
  },
];
const cloud = new Image();
cloud.src = asset("/img/cloud.png");
function drift(c: CanvasRenderingContext2D, { left, clouds }: (typeof windows)[number], clock: number) {
  if (!cloud.naturalWidth) return;
  for (const [x, y, size, speed] of clouds) {
    const w = (cloud.naturalWidth / 1.493) * size,
      h = (cloud.naturalHeight / 1.493) * size;
    // Wrap well outside the glass so clouds never pop in or out.
    const start = left - w / 2 - 6,
      span = 107 + w + 12;
    const at = start + ((((x - start + clock * speed) % span) + span) % span);
    c.drawImage(cloud, at - w / 2, y - h / 2 + Math.sin(clock * 0.35 + x) * 1.2, w, h);
  }
}
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const brightness = (age: number, duration: number) =>
  age < 0 || age > duration ? 0 : Math.sin((Math.PI * age) / duration);
const glows = new Map<string, HTMLCanvasElement>();
function glow(c: CanvasRenderingContext2D, x: number, y: number, r: number, strength: number, color = "255,192,88") {
  if (strength <= 0) return;
  let tile = glows.get(color);
  if (!tile) {
    tile = document.createElement("canvas");
    tile.width = tile.height = 128;
    const ctx = tile.getContext("2d")!,
      g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [stop, alpha] of [
      [0, 1],
      [0.16, 0.62],
      [0.5, 0.17],
      [1, 0],
    ] as const)
      g.addColorStop(stop, "rgba(" + color + "," + alpha + ")");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    glows.set(color, tile);
  }
  c.globalAlpha = clamp(strength);
  c.drawImage(tile, x - r, y - r, r * 2, r * 2);
  c.globalAlpha = 1;
}
function meteor(c: CanvasRenderingContext2D, f: number, offset: number, reverse: boolean) {
  if (f <= 0 || f >= 1) return;
  c.save();
  c.translate(reverse ? 460 : 345, 99 + offset);
  if (reverse) c.scale(-1, 1);
  c.rotate(0.49);
  const x = f * 150;
  c.globalAlpha = clamp(Math.sin(f * Math.PI) * 2);
  const trail = c.createLinearGradient(x - 46, 0, x, 0);
  trail.addColorStop(0, "rgba(177,214,255,0)");
  trail.addColorStop(1, "#fff2c4");
  c.fillStyle = trail;
  c.beginPath();
  c.moveTo(x - 46, 0);
  c.lineTo(x, -1.1);
  c.lineTo(x, 1.1);
  c.fill();
  glow(c, x, 0, 9, 0.9, "214,231,255");
  c.fillStyle = "#fff";
  c.beginPath();
  c.arc(x, 0, 1.55, 0, Math.PI * 2);
  c.fill();
  c.restore();
}
export const cloudReady = cloud.decode();
type Frame = {
  petSize: number;
  W: number;
  H: number;
  cam: T.Camera;
  t: number;
  still: boolean;
  blocked: boolean;
  quiet: boolean;
  /** The music, both from 0 to 1: each beat as it comes, and how lively it has been lately. */
  pulse: number;
  swell: number;
  /** How far the lamps have sunk in the hush before a gulp. */
  hush: number;
};
export type Toy = "box" | "teddy";
export function roomEffects(
  app: HTMLElement,
  { mesh: bg, uniforms }: Backdrop,
  play: (name: Sound, rate?: number) => void,
  // Where on the screen a toy was tapped, from the middle, y up.
  toy: (name: Toy, x: number, y: number) => void,
) {
  const canvas = document.createElement("canvas");
  canvas.width = 1440;
  canvas.height = 576;
  const c = canvas.getContext("2d")!;
  c.scale(1.6, 1.6);
  const map = new T.CanvasTexture(canvas);
  map.generateMipmaps = false;
  map.minFilter = T.LinearFilter;
  uniforms.glow.value = map;
  const wrap = document.createElement("div");
  wrap.id = "room-controls";
  app.prepend(wrap);
  let shower = -50,
    chase = -50,
    lit = false,
    automatic = 5,
    shoot = -50,
    which = 1,
    last = -1,
    clock = 0,
    refresh = true;
  const lights: { button: HTMLButtonElement; x: number; y: number; w: number; h: number }[] = [];
  function control(label: string, x: number, y: number, w: number, h: number, fn: (button: HTMLButtonElement) => void) {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-label", label);
    button.onclick = () => {
      fn(button);
      refresh = true;
    };
    wrap.append(button);
    lights.push({ button, x, y, w, h });
    return button;
  }
  control("Wish on the moon", 406, 172, 102, 167, () => {
    shower = clock;
    play("sparkle", 1.16);
  });
  control("Send a shooting star", 150, 165, 105, 175, () => {
    shower = clock;
    play("sparkle", 0.95);
  });
  control("Light up the fairy lights", 691, 248, 390, 42, () => {
    chase = clock;
    play("sparkle", 1.04);
  });
  control("Twinkle the curtain lights", 489, 153, 28, 138, () => {
    chase = clock - 0.42;
    play("sparkle", 1.12);
  });
  control("Illuminate the constellation", 670, 162, 76, 102, (b) => {
    lit = !lit;
    b.setAttribute("aria-pressed", String(lit));
  }).setAttribute("aria-pressed", "false");
  for (const [name, label, x, y, w, h] of [
    ["box", "Open the toy box", 84, 424, 140, 118],
    ["teddy", "Squeeze the teddy", 280, 275, 40, 50],
  ] as const)
    control(label, x, y, w, h, (b) => {
      const box = b.getBoundingClientRect(),
        all = app.getBoundingClientRect();
      toy(
        name,
        box.left + box.width / 2 - all.left - all.width / 2,
        all.top + all.height / 2 - box.top - box.height * (name === "box" ? 0.35 : 0.5),
      );
    });
  // The page can stay open for days, so look at the calendar now and then.
  let now = season(new Date()),
    checked = 0;
  let previous = 0,
    layout = "";
  return ({ W, H, cam, t, still, blocked, quiet, petSize, pulse, swell, hush }: Frame) => {
    const dt = previous ? Math.min(0.1, t - previous) : 0;
    previous = t;
    const scale = 1 / (1 + 500 / cam.position.z);
    const w = bg.scale.x * scale,
      h = bg.scale.y * scale;
    const left = (W - w) / 2 - cam.position.x * scale,
      top = (H - h) / 2 - (bg.position.y - cam.position.y) * scale;
    wrap.hidden = blocked;
    // Moving buttons makes the browser lay the page out, so only when needed.
    const next = [left, top, w, h, W, H, petSize].map(Math.round).join();
    const moved = next !== layout;
    layout = next;
    for (const item of moved ? lights : []) {
      const { button, x, y, w: width, h: height } = item;
      const cx = left + (x * w) / 900,
        cy = top + (y * h) / 1012.5;
      const bw = Math.max(44, (width * w) / 900),
        bh = Math.max(44, (height * h) / 1012.5);
      const l = Math.max(x === 691 ? W / 2 + petSize / 2 : 0, cx - bw / 2),
        r = Math.min(W, cx + bw / 2);
      button.hidden = r - l < 24 || cy < 0 || cy > H;
      if (!button.hidden)
        Object.assign(button.style, {
          left: l + "px",
          top: cy - bh / 2 + "px",
          width: r - l + "px",
          height: bh + "px",
        });
    }
    if (!still && !quiet && !blocked) clock += dt;
    // The same lights fall on whoever is sitting on the rug.
    const mood = {
      moon:
        1 +
        (still ? 0 : 0.9 * brightness(clock - shower, 2.75) + 0.05 * Math.sin(clock * 0.7)) +
        0.24 * swell -
        0.12 * hush,
      lamp:
        1 +
        (still
          ? 0
          : 0.3 * brightness(clock - chase, 2.4) + 0.022 * Math.sin(clock * 5) + 0.013 * Math.sin(clock * 11.3)) +
        // Small enough to feel more than see: each beat adds a few hundredths to what is on the screen.
        0.13 * pulse -
        0.24 * hush,
    };
    if (!refresh && clock - last < 0.05) return mood;
    refresh = false;
    last = clock;
    if (clock > checked + 600) {
      checked = clock;
      now = season(new Date());
    }
    if (clock > automatic) {
      shoot = clock;
      automatic = clock + 12 + Math.random() * 15;
      which = Math.random() < 0.7 ? 1 : 0;
    }
    c.globalCompositeOperation = "source-over";
    c.clearRect(0, 0, 900, 360);
    for (let i = 0; i < 2; i++) {
      c.save();
      c.clip(panes[i]);
      drift(c, windows[i], clock);
      outside(c, now, i, clock, (x, y, r, strength, color) => {
        c.globalCompositeOperation = "lighter";
        glow(c, x, y, r, strength, color);
        c.globalCompositeOperation = "source-over";
      });
      c.globalCompositeOperation = "lighter";
      if (!i) c.translate(-257, -12);
      if (!still) {
        if (which === i) meteor(c, (clock - shoot) / 1.17, 4, false);
        for (let j = 0; j < 4; j++) meteor(c, (clock - shower - j * 0.4) / 1.06, j * 15, i === 0);
      }
      c.restore();
    }
    c.globalCompositeOperation = "lighter";
    const moon = still ? 0 : brightness(clock - shower, 2.75);
    glow(c, 430, 130, 46, 0.11 + moon * 0.55 + 0.055 * Math.sin(clock * 1.45), "255,236,173");
    for (const [i, [x, y]] of bulbs.entries()) {
      const chased = still ? 0 : brightness(clock - chase - i * 0.054, 0.72);
      glow(
        c,
        x,
        y,
        13 + 8 * chased + 2 * pulse,
        0.16 + 0.13 * Math.sin(clock * 1.4 + i * 1.3) + chased * 0.75 + pulse * 0.2,
      );
    }
    glow(c, 420, 309, 32, 0.15 + 0.032 * Math.sin(clock * 5) + 0.016 * Math.sin(clock * 11));
    if (lit) {
      glow(c, 670, 162, 51, 0.42, "161,193,255");
      for (const [x, y] of [
        [650, 141],
        [686, 134],
        [661, 158],
        [680, 170],
        [657, 190],
      ])
        glow(c, x, y, 9, 0.87 + 0.13 * Math.sin(clock * 2 + x));
    }
    map.needsUpdate = true;
    return mood;
  };
}
