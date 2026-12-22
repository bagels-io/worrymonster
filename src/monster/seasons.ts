// What is going on outside, at the times of year that have something going on. room.ts clips each
// window to its panes and calls this; the units are the artwork's, as there.
import type { Season } from "./magic";

type Ctx = CanvasRenderingContext2D;
type Glow = (x: number, y: number, r: number, strength: number, color?: string) => void;
const frac = (x: number) => x - Math.floor(x);
const chance = (n: number) => frac(Math.sin(n * 127.1 + 3.7) * 43758.5453);
// Left, top, width and sill of each window.
const views = [
  { x: 92, y: 62, w: 110, sill: 266 },
  { x: 354, y: 86, w: 102, sill: 253 },
];

function snow(c: Ctx, i: number, clock: number) {
  const { x, y, w, sill } = views[i],
    h = sill - y + 8;
  c.fillStyle = "#f4f8ff";
  for (let n = 0; n < 46; n++) {
    const near = chance(n + i * 90),
      fall = frac(chance(n * 3.1 + i) + clock * (0.045 + 0.07 * near));
    c.globalAlpha = 0.35 + 0.6 * near;
    c.beginPath();
    c.arc(
      x + frac(chance(n * 7.7 + i * 5) + 0.02 * Math.sin(clock * 0.7 + n)) * w,
      y - 4 + fall * h,
      0.55 + 1.15 * near * near,
      0,
      7,
    );
    c.fill();
  }
  // It has settled against the glass.
  c.globalAlpha = 0.93;
  c.fillStyle = "#e3ecfb";
  c.beginPath();
  c.moveTo(x - 4, sill + 9);
  for (let k = 0; k <= 12; k++) {
    const f = k / 12;
    c.lineTo(x - 4 + f * (w + 8), sill - 4 - 3.4 * Math.sin(f * 9 + i * 2) ** 2 - 9 * (2 * f - 1) ** 4);
  }
  c.lineTo(x + w + 4, sill + 9);
  c.fill();
  c.globalAlpha = 1;
}

/** A sleigh crosses one window, disappears behind the wall and turns up in the other. */
function sleigh(c: Ctx, clock: number, glow: Glow) {
  const f = ((clock + 34) % 48) / 11;
  if (f > 1) return;
  const x = 60 + 470 * f,
    y = 128 - 34 * Math.sin(f * Math.PI * 0.9) + 2 * Math.sin(clock * 2);
  c.save();
  c.translate(x, y);
  c.rotate(-0.12 + 0.24 * f);
  c.scale(1.12, 1.12);
  // Lit up, or the night swallows it.
  c.strokeStyle = c.fillStyle = "#f6d9a0";
  c.lineCap = "round";
  c.shadowColor = "rgba(255,196,110,.9)";
  c.shadowBlur = 5;
  c.lineWidth = 0.9;
  for (let deer = 0; deer < 3; deer++) {
    const dx = -7 - deer * 11,
      stride = Math.sin(clock * 9 + deer * 2);
    c.save();
    c.translate(dx, Math.sin(clock * 9 + deer) * 0.7);
    c.beginPath();
    c.ellipse(0, 0, 3.6, 1.7, 0, 0, 7);
    c.ellipse(4.6, -3.2, 1.7, 1.05, 0.35, 0, 7);
    c.fill();
    c.beginPath();
    c.moveTo(2.4, -0.4);
    c.lineTo(4, -2.8);
    c.moveTo(-2.4, 0.8);
    c.lineTo(-4 - stride, 4.2);
    c.moveTo(2.2, 0.9);
    c.lineTo(4.2 + stride, 3.8);
    c.moveTo(4, -4);
    c.lineTo(3.2, -7);
    c.moveTo(3.6, -5.4);
    c.lineTo(5, -6.7);
    c.stroke();
    c.restore();
  }
  c.beginPath();
  c.moveTo(-33, -1);
  c.lineTo(-44, 0);
  c.stroke();
  c.fillStyle = "#e4564d";
  c.beginPath();
  c.moveTo(-43, -1);
  c.quadraticCurveTo(-46, 4, -53, 3.4);
  c.quadraticCurveTo(-58, 2.6, -57, -5);
  c.quadraticCurveTo(-52, -1.6, -48, -1.4);
  c.closePath();
  c.fill();
  c.beginPath();
  c.moveTo(-42, 5);
  c.quadraticCurveTo(-46, 6.4, -57, 5.6);
  c.stroke();
  // The driver in his hat, and a sack behind him.
  for (const [color, dx, dy, w, h] of [
    ["#b98a55", -54, -5, 3, 3.5],
    ["#e4564d", -49, -4, 2.5, 3.2],
    ["#fff3e2", -48.6, -7.6, 1.7, 1.7],
    ["#e4564d", -49, -9.4, 1.7, 1],
  ] as const) {
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(dx, dy, w, h, 0, 0, 7);
    c.fill();
  }
  c.restore();
  glow(x - 0.6, y - 2.4, 6, 0.95, "255,80,60");
  for (let i = 0; i < 14; i++) {
    const back = i / 14;
    glow(
      x - 60 - back * 46,
      y + 3 + 5 * chance(i + Math.floor(clock * 4)) + back * 6,
      2.6,
      0.8 * (1 - back),
      "255,226,150",
    );
  }
}

const colours = ["255,120,110", "255,214,110", "130,220,255", "190,150,255", "140,240,170"];
function fireworks(i: number, clock: number, glow: Glow) {
  const { x, y, w } = views[i];
  for (let lane = 0; lane < 2; lane++) {
    const beat = clock / 2.7 + lane * 0.5 + i * 0.27,
      n = Math.floor(beat) * 2 + lane + i * 50,
      age = frac(beat) * 2.7;
    const cx = x + w * (0.2 + 0.6 * chance(n)),
      cy = y + 34 + 62 * chance(n + 0.5),
      color = colours[Math.floor(chance(n + 0.2) * colours.length)];
    if (age < 0.7) {
      const up = age / 0.7;
      glow(cx, cy + 120 * (1 - up) ** 1.6, 6, 1, "255,226,170");
      continue;
    }
    const f = (age - 0.7) / 1.9,
      far = 40 * (1 - (1 - Math.min(1, f)) ** 3);
    if (f > 1) continue;
    if (f < 0.25) glow(cx, cy, 54, 0.8 * (1 - f / 0.25), color);
    for (let k = 0; k < 26; k++) {
      const a = (k / 26) * Math.PI * 2,
        r = far * (k % 2 ? 1 : 0.62);
      for (let tail = 0; tail < 3; tail++)
        glow(
          cx + Math.cos(a) * r * (1 - tail * 0.09),
          cy + Math.sin(a) * r * (1 - tail * 0.09) + 14 * f * f,
          5.6 - tail * 1.1,
          1.5 * (1 - f * f) * (1 - tail * 0.3),
          color,
        );
    }
  }
}

function heart(c: Ctx, x: number, y: number, s: number, turn: number) {
  c.save();
  c.translate(x, y);
  c.rotate(turn);
  c.beginPath();
  c.moveTo(0, s * 0.9);
  c.bezierCurveTo(-s * 1.5, -s * 0.2, -s * 0.8, -s * 1.2, 0, -s * 0.4);
  c.bezierCurveTo(s * 0.8, -s * 1.2, s * 1.5, -s * 0.2, 0, s * 0.9);
  c.fill();
  c.restore();
}
function hearts(c: Ctx, i: number, clock: number) {
  const { x, y, w, sill } = views[i];
  for (let n = 0; n < 13; n++) {
    const up = frac(chance(n + i * 40) + clock * (0.035 + 0.03 * chance(n + 9))),
      s = 2.4 + 4.4 * chance(n + 0.3);
    c.globalAlpha = 0.85 * Math.sin(Math.PI * up);
    c.fillStyle = n % 3 ? "#ff8fae" : "#ffc2d1";
    heart(
      c,
      x + w * chance(n * 5.3 + i) + 5 * Math.sin(clock * 0.8 + n),
      sill - (sill - y) * up,
      s,
      0.25 * Math.sin(clock + n),
    );
  }
  c.globalAlpha = 1;
}

function bats(c: Ctx, i: number, clock: number, glow: Glow) {
  const { x, w, y, sill } = views[i];
  glow(x + w / 2, sill + 6, 90, 0.34, "255,120,40");
  c.fillStyle = "#0b0716";
  c.shadowColor = "rgba(255,168,96,.9)";
  c.shadowBlur = 2.5;
  for (let n = 0; n < 5; n++) {
    const f = frac(chance(n) + clock * (0.035 + 0.02 * chance(n + 4))),
      bx = 40 + 470 * f,
      by = y + 26 + 86 * chance(n + 2) + 9 * Math.sin(clock * 1.3 + n * 2),
      s = 4 + 3.4 * chance(n + 7),
      flap = Math.sin(clock * 11 + n * 2);
    c.beginPath();
    c.moveTo(bx, by - s * 0.35);
    for (const d of [1, -1]) {
      c.quadraticCurveTo(bx + d * s * 0.8, by - s * (0.5 + 0.7 * flap), bx + d * s * 1.8, by - s * 0.6 * flap);
      c.quadraticCurveTo(bx + d * s * 1.1, by + s * 0.05, bx, by + s * 0.45);
      c.lineTo(bx, by - s * 0.35);
    }
    c.fill();
  }
  c.shadowBlur = 0;
  // Someone small peeps over the sill of the right-hand window.
  if (!i) return;
  const beat = (clock + 9) % 19,
    peep = Math.sin(Math.PI * Math.min(1, beat / 5)) ** 0.6;
  if (beat > 5) return;
  const gx = x + w * 0.27,
    gy = sill + 26 - 40 * peep;
  glow(gx, gy, 34, 0.35, "190,215,255");
  c.fillStyle = "#eef4ff";
  c.globalAlpha = 0.93;
  c.beginPath();
  c.arc(gx, gy, 12, Math.PI, 0);
  c.lineTo(gx + 12, gy + 34);
  c.lineTo(gx - 12, gy + 34);
  c.fill();
  c.globalAlpha = 1;
  c.fillStyle = "#1d1b33";
  c.beginPath();
  c.ellipse(gx - 4, gy, 1.7, 2.3, 0, 0, 7);
  c.ellipse(gx + 4, gy, 1.7, 2.3, 0, 0, 7);
  c.ellipse(gx, gy + 5.5, 1.5, 2, 0, 0, 7);
  c.fill();
}

/** Paint window `i`. `glow` adds light; everything else is painted over the sky. */
export function outside(c: Ctx, now: Season, i: number, clock: number, glow: Glow) {
  if (!now) return;
  c.save();
  if (now === "christmas" || now === "snow") {
    if (now === "christmas") sleigh(c, clock, glow);
    snow(c, i, clock);
  } else if (now === "love") hearts(c, i, clock);
  else if (now === "spooky") bats(c, i, clock, glow);
  else fireworks(i, clock, glow);
  c.restore();
}
