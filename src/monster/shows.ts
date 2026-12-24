// The shows: dragon breath, a disco, a visiting ghost and so on. main.ts starts one, then calls
// frame() on every frame with where he is; it draws into fx and says how he should move.
import type { Fx, RGB, Sprite } from "./fx";
import { fireColor } from "./fx";
import type { Gesture, Prop } from "./idle";
import type { Show } from "./magic";
import { breath, pulse } from "./surprises";
import type { Synth } from "./synth";

export type Point = { x: number; y: number };
export type Stage = {
  t: number;
  dt: number;
  W: number;
  H: number;
  /** His height, where he sits, and the parts of him that things come out of. */
  size: number;
  base: number;
  mouth: Point;
  nose: Point;
  horns: [Point, Point];
  ears: [Point, Point];
  /** The pulse of the music, from 0 to 1 (see pulse.ts). */
  pulse: number;
  /** Whether he can play his part, or is still busy eating, reading or listening. */
  free: boolean;
};
/** What a show asks of him. lift is in body lengths, roll in radians. */
export type Cue = { act?: { name: Gesture; t: number }; lift: number; roll: number };

const rand = Math.random,
  between = (a: number, b: number) => a + rand() * (b - a),
  clamp = (x: number) => Math.min(1, Math.max(0, x)),
  smooth = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x)),
  /** Eases in, holds, and eases out by the end. */
  swell = (t: number, length: number, inn = 1, out = 1) => smooth(t / inn) * smooth((length - t) / out),
  pick = <T>(items: readonly T[]) => items[Math.floor(rand() * items.length)];
const toys = ["paper", "bubbles", "fireflies", "balloons"] as const;
const bright: RGB[] = [
  [1, 0.45, 0.56],
  [1, 0.8, 0.33],
  [0.45, 0.85, 0.75],
  [0.5, 0.72, 1],
  [0.78, 0.58, 1],
  [1, 0.62, 0.36],
];
const ash: RGB = [0.62, 0.58, 0.66],
  cream: RGB = [1, 0.94, 0.78],
  pink: RGB = [1, 0.5, 0.66];
export const showLength: Record<Show, number> = {
  dragon: 9,
  boo: 7,
  disco: 10,
  party: 9,
  bubbles: 9,
  rainbow: 9,
  yay: 8.5,
  space: 12,
  snow: 12,
  love: 8,
  night: 12,
};

// His part in each show: which of his moves, how far into the show it can start, and whether its
// middle (which repeats every two seconds) goes round and round.
const parts: Record<Show, { name: Gesture; after: number; loop?: boolean }> = {
  dragon: { name: "roar", after: 0.7 },
  boo: { name: "startle", after: 1.4 },
  disco: { name: "disco", after: 0.4, loop: true },
  party: { name: "cheer", after: 1.2 },
  bubbles: { name: "bubble", after: 0.8 },
  rainbow: { name: "cheer", after: 2.2 },
  yay: { name: "cheer", after: 1.1 },
  space: { name: "float", after: 1, loop: true },
  snow: { name: "catch", after: 1 },
  love: { name: "hug", after: 0.9 },
  night: { name: "yawn", after: 2.6 },
};
/** Where a move is up to when its middle repeats: at seconds in, of length in all (4, 6, 8 and so on). */
export const loopTime = (at: number, length: number) =>
  at < 1 ? at : at > length - 1 ? 4 - (length - at) : 1 + ((at - 1) % 2);

export function makeShows(fx: Fx, synth: Synth, giggle: (rate: number) => void) {
  let show: Show | null = null,
    began = 0,
    side = 1,
    done = new Set<string>(),
    spare: Record<string, number> = {},
    candles = -99,
    puffed = false,
    fireflies = -99,
    onStage = -1,
    spray = 0,
    turn = -1,
    closing = -1,
    muffled = false,
    solo: { name: Gesture; began: number } | null = null,
    flyFrom: Point = { x: 0, y: 0 };
  // About this many a second, however fast the screen is.
  function each(name: string, rate: number, dt: number, make: () => void) {
    if (muffled) return;
    spare[name] = Math.min(12, (spare[name] ?? 0) + rate * dt);
    while (spare[name] >= 1) {
      spare[name]--;
      make();
    }
  }
  const once = (name: string, due: boolean, fn: () => void) => {
    if (!due || muffled || done.has(name)) return;
    done.add(name);
    fn();
  };

  // Each candle flame lags behind whatever carries it, as real ones do: they trail when he moves, spring
  // back when he stops, and stretch when he drops.
  type Wick = { t: number; x: number; y: number; vx: number; vy: number; bend: number; push: number };
  const wicks = new Map<string, Wick>();
  function follow(key: string, { x, y }: Point, { t, dt, size }: Stage, gust = 0) {
    let wick = wicks.get(key);
    if (!wick || Math.abs(t - wick.t) > 0.25) wicks.set(key, (wick = { t, x, y, vx: 0, vy: 0, bend: 0, push: 0 }));
    if (dt > 0 && t > wick.t) {
      const keep = Math.exp(-dt * 14),
        limit = (v: number) => Math.min(3, Math.max(-3, v));
      wick.vx = wick.vx * keep + limit((x - wick.x) / dt / size) * (1 - keep);
      wick.vy = wick.vy * keep + limit((y - wick.y) / dt / size) * (1 - keep);
      const to = Math.min(0.9, Math.max(-0.9, -1.1 * wick.vx + gust));
      // Small steps keep the spring steady at low frame rates.
      for (let left = dt; left > 0; left -= 0.016) {
        const h = Math.min(0.016, left);
        wick.push += ((to - wick.bend) * 190 - wick.push * 13) * h;
        wick.bend += wick.push * h;
      }
      Object.assign(wick, { t, x, y });
    }
    return wick;
  }
  /** How strongly a flame burns from moment to moment: restless, with a gutter now and then. */
  function flicker(t: number, seed: number) {
    const s = seed * 17.3,
      restless = Math.sin(t * 7.3 + s) * 0.5 + Math.sin(t * 12.7 + s * 2.1) * 0.3 + Math.sin(t * 23.1 + s * 3.7) * 0.2,
      gutter = Math.max(0, Math.sin(t * 1.9 + s) * Math.sin(t * 3.1 + s * 1.7) - 0.55) / 0.45;
    return 1 + 0.13 * restless - 0.34 * gutter;
  }

  const ember = (x: number, y: number, vx: number, vy: number, s: number, life = 1.2, color = fireColor) =>
    fx.add({
      kind: "glow",
      x,
      y,
      vx,
      vy,
      w: s,
      grow: 0.3,
      life,
      drag: 1.4,
      rise: 60,
      color,
      light: 1,
      sway: 5,
      swing: 7,
    });
  /** heat: 1 straight out of a fire, which shoots up glowing, down to 0.3 for a wisp off a wick. */
  function smoke(x: number, y: number, s: number, vx = 0, alpha = 0.34, heat = 1) {
    fx.add({
      kind: "smoke",
      x: x + between(-s, s) * 0.12,
      y,
      vx: vx + between(-s, s) * 0.12,
      vy: s * between(0.4, 0.7),
      w: s * 0.45,
      grow: 3.6,
      heat,
      cools: between(0.7, 1),
      rise: s * 11,
      drag: 1.7,
      spin: between(-0.6, 0.6),
      life: between(1.7, 2.6),
      color: ash,
      alpha,
      fadeIn: 0.08,
      fadeOut: 0.8,
    });
  }

  /** A jet of fire from his mouth. turn is measured from straight up, clockwise. */
  function breathe({ t, dt, size, mouth }: Stage, strength: number, turn: number, color = fireColor) {
    if (strength <= 0.01) return;
    const dx = Math.sin(turn),
      dy = Math.cos(turn),
      flicker = 0.9 + 0.1 * Math.sin(t * 31) * Math.sin(t * 47);
    each("jet", 62 * strength, dt, () => {
      const aim = turn + between(-0.13, 0.13),
        speed = size * between(1.5, 2.2) * (0.55 + 0.45 * strength);
      fx.add({
        kind: "puff",
        x: mouth.x + dx * size * 0.03,
        y: mouth.y + dy * size * 0.03,
        vx: Math.sin(aim) * speed,
        vy: Math.cos(aim) * speed,
        // Fire is lighter than the air it is blown into, and less so as it burns out.
        heat: 1,
        cools: 0.9,
        rise: size * 0.95,
        drag: 2.1,
        w: size * between(0.1, 0.14),
        grow: between(3.6, 5),
        spin: between(-3, 3),
        life: between(0.42, 0.72),
        color,
        light: 0.4,
        fadeIn: 0.02,
        fadeOut: 0.3,
      });
    });
    each("embers", 34 * strength, dt, () => {
      const aim = turn + between(-0.5, 0.5),
        speed = size * between(0.7, 2);
      ember(mouth.x, mouth.y, Math.sin(aim) * speed, Math.cos(aim) * speed, size * between(0.018, 0.04), 1.5, color);
    });
    each("soot", 14 * strength, dt, () => {
      const far = size * between(0.5, 0.75);
      smoke(mouth.x + dx * far, mouth.y + dy * far, size * 0.2, dx * size * 0.45, 0.42);
    });
    const long = size * 0.62 * strength * flicker;
    fx.put("flame", mouth.x + dx * long * 0.46, mouth.y + dy * long * 0.46, size * 0.17 * strength, long, {
      turn: -turn,
      color,
      light: 0.55,
      seed: 0.31,
    });
    fx.put("glow", mouth.x + dx * size * 0.05, mouth.y + dy * size * 0.05, size * 0.3, size * 0.3, {
      color,
      alpha: 0.75 * strength * flicker,
      light: 1,
    });
    const c: RGB = [color[0] * 1.05, color[1] * 0.95, color[2] * 0.8];
    fx.light(mouth.x + dx * size * 0.4, mouth.y + dy * size * 0.4, size * 1.9, c, 0.6 * strength * flicker);
  }

  function firework(x: number, y: number, r: number, t: number) {
    const deep = ([r, g, b]: RGB): RGB => [r ** 2, g ** 2, b ** 2],
      color = deep(pick(bright)),
      second = deep(pick(bright)),
      heart = rand() < 0.22,
      count = heart ? 34 : 44;
    synth.bang();
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      let vx = Math.cos(a) * between(0.75, 1.05),
        vy = Math.sin(a) * between(0.75, 1.05);
      if (heart) {
        vx = (16 * Math.sin(a) ** 3) / 15;
        vy = (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 15;
      } else if (i % 3 === 0) {
        vx *= 0.55;
        vy *= 0.55;
      }
      // A trail with a spark at its head.
      const path = {
        x,
        y,
        vx: vx * r * 2.6,
        vy: vy * r * 2.6,
        rise: -r * 0.5,
        drag: 2.3,
        life: between(1.3, 1.9),
        color: heart ? pink : i % 3 ? color : second,
        behind: true,
        light: 1,
        fadeIn: 0.01,
        fadeOut: 0.45,
      };
      fx.add({
        ...path,
        kind: "streak",
        x: x - vx * r * 0.13,
        y: y - vy * r * 0.13,
        w: r * 0.075,
        h: r * 0.36,
        grow: 0.5,
      });
      fx.add({ ...path, kind: "glow", w: r * 0.13, grow: 0.7 });
    }
    for (let i = 0; i < 22; i++)
      fx.add({
        kind: "glow",
        x: x + between(-r, r) * 0.8,
        y: y + between(-r, r) * 0.8,
        vy: -r * 0.12,
        w: r * 0.13,
        wait: between(0.45, 1.3),
        life: 0.4,
        color: cream,
        behind: true,
        light: 1,
      });
    fx.add({ kind: "glow", x, y, w: r * 1.6, life: 0.5, color, behind: true, light: 1, alpha: 0.7, fadeIn: 0.02 });
    flashes.push({ x, y, r, color, t });
  }
  let partLength = 4;
  let flashes: { x: number; y: number; r: number; color: RGB; t: number }[] = [];

  function burstOfPaper(x: number, y: number, dir: number, size: number, count = 46) {
    for (let i = 0; i < count; i++) {
      const a = dir * between(0.05, 0.85),
        speed = size * between(1, 3.1);
      fx.add({
        kind: i % 9 ? "paper" : "sprite",
        sprite: i % 2 ? "star" : "heart",
        x,
        y,
        vx: Math.sin(a) * speed,
        vy: Math.cos(a) * speed,
        rise: -size * 0.85,
        drag: 1.5,
        w: size * (i % 9 ? 0.03 : 0.06),
        h: size * (i % 9 ? 0.045 : 0.06),
        spin: between(-5, 5),
        tumble: i % 9 ? between(5, 12) : 0,
        sway: size * 0.03,
        swing: between(2, 4),
        life: between(2.6, 4.4),
        color: pick(bright),
        behind: rand() < 0.4,
        fadeIn: 0.01,
        fadeOut: 0.2,
      });
    }
  }
  function bubble(x: number, y: number, s: number, vx: number, vy: number, wait = 0, behind = false) {
    fx.add({
      kind: "bubble",
      x,
      y,
      vx,
      vy,
      w: s,
      grow: 1.12,
      rise: s * 0.1,
      drag: 0.35,
      sway: s * 0.35,
      swing: between(1, 2),
      life: between(4.5, 7.5),
      wait,
      behind,
      pops: true,
      fadeIn: 0.05,
      fadeOut: 0.04,
    });
  }
  function balloon(x: number, y: number, s: number, wait = 0) {
    fx.add({
      kind: "sprite",
      sprite: "balloon",
      x,
      y,
      vy: s * between(1.1, 1.5),
      w: s,
      h: s,
      sway: s * 0.22,
      swing: between(0.8, 1.5),
      life: 7,
      wait,
      color: pick(bright),
      behind: rand() < 0.55,
      pops: true,
      fadeIn: 0.02,
      fadeOut: 0.05,
    });
  }
  function hearts(x: number, y: number, s: number, count: number) {
    for (let i = 0; i < count; i++)
      fx.add({
        kind: "sprite",
        sprite: "heart",
        x,
        y,
        vx: between(-1, 1) * s * 3.5,
        vy: s * between(3, 7),
        w: s * between(0.6, 1.2),
        drag: 1.1,
        rise: s,
        sway: s * 0.3,
        swing: between(2, 4),
        turn: between(-0.3, 0.3),
        life: between(1.4, 2.6),
        wait: i * 0.045,
        color: pick([pink, [1, 0.68, 0.75], [0.96, 0.42, 0.55]]),
        fadeIn: 0.12,
      });
  }

  // What fills the room in each show, given its age in seconds, how far in or out it has faded, and
  // how long he has been playing his part (below 0 until he starts).
  const scenes: Record<Show, (stage: Stage, age: number, k: number, part: number) => Partial<Cue> | void> = {
    dragon(stage, age, k, part) {
      const { t, dt, W, H, size, base, mouth } = stage;
      fx.dim(1 - 0.3 * k, 1 - 0.36 * k, 1 - 0.4 * k);
      fx.light(
        0,
        base + size * 0.4,
        size * 1.7,
        fireColor,
        0.26 * k * (0.85 + 0.15 * Math.sin(t * 9) * Math.sin(t * 5.3)),
      );
      each("drift", 22 * k, dt, () =>
        ember(between(-0.5, 0.5) * W, -H * 0.3, between(-20, 20), between(60, 190), size * between(0.016, 0.034), 3.4),
      );
      // One more roar, straight up, whose sparks hang in the air as a heart.
      const roar = part - 0.36;
      once("roar", roar > 0, () => synth.fire(1.5));
      breathe(stage, swell(roar, 1.5, 0.22, 0.4), 0.07 * Math.sin(age * 5));
      const form = part - 1.2;
      if (form > 0 && form < 3.6) {
        // It fits between his hat and the logo.
        const top = H / 2 - (W < 700 ? H * 0.225 : Math.min(120, H * 0.15)),
          foot = base + size * 1.02,
          here = smooth(form / 0.7),
          r = (Math.min(size * 0.62, Math.max(size * 0.3, top - foot)) / 31) * here * (1 + 0.04 * Math.sin(age * 7)),
          cy = foot + r * 17,
          burn = swell(form, 3.6, 0.6, 1.1),
          y0 = mouth.y + (cy - mouth.y) * here;
        fx.put("glow", 0, y0, r * 62, r * 58, { color: [1, 0.3, 0.2], alpha: 0.4 * burn, light: 1 });
        for (let i = 0; i < 44; i++) {
          const a = (i / 44) * Math.PI * 2,
            x = 16 * Math.sin(a) ** 3,
            y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a),
            s = r * 7.5 * burn * (0.88 + 0.12 * Math.sin(age * 9 + i * 2.4));
          fx.put("flame", x * r, y0 + y * r + s * 0.45, s * 1.5, s * 1.6, {
            color: [1, 0.34, 0.1],
            light: 0.35,
            seed: i * 0.137,
          });
          if (i % 2)
            fx.put("glow", x * r, y0 + y * r, s * 1.5, s * 1.5, { color: fireColor, alpha: 0.4 * burn, light: 1 });
        }
        fx.light(0, cy, size * 1.3, [1, 0.45, 0.4], 0.5 * swell(form, 3.6, 0.6, 1.1));
      }
    },
    boo({ dt, W, size, base }, age, k, part) {
      fx.dim(1 - 0.38 * k, 1 - 0.34 * k, 1 - 0.18 * k);
      // It peeps over his shoulder until he is free to notice, then out it comes. A wave, and away.
      const peep = 0.55 + 0.12 * Math.sin(age * 2.3),
        up = Math.max(peep * smooth((age - 0.3) / 0.9), smooth((part + 0.25) / 0.3)),
        out = smooth((part - 0.9) / 1.1),
        away = smooth((part - 4) / 1.5);
      const x = side * Math.min(size * (0.3 + 0.34 * out), W / 2 - size * 0.16) + size * 0.03 * Math.sin(age * 2.1);
      const y = base + size * (0.52 + 0.46 * up + 0.03 * Math.sin(age * 3.1) + 0.5 * away);
      const s = size * (0.44 + 0.04 * out);
      const look = {
        sprite: "ghost" as const,
        alpha: 0.93 * smooth(age / 0.5) * (1 - away),
        turn: 0.13 * Math.sin(age * 2.6) - side * 0.1,
      };
      fx.put("glow", x, y, s * 2.3, s * 2.3, {
        color: [0.62, 0.74, 1],
        alpha: 0.3 * (1 - away),
        light: 1,
        behind: true,
      });
      fx.put("sprite", x, y, s * (1 + 0.03 * Math.sin(age * 6)), s, { ...look, behind: true });
      fx.light(x, y, size * 0.95, [0.6, 0.72, 1], 0.5 * k * (1 - away));
      once("boo", part > -0.15, () => synth.boo());
      once("giggle", part > 1.2, () => giggle(1.32));
      each("wisps", 5 * k * up, dt, () =>
        fx.add({
          kind: "glow",
          x: x + between(-0.2, 0.2) * size,
          y: y - s * 0.3,
          vy: size * 0.08,
          w: size * 0.035,
          life: 1.3,
          color: [0.75, 0.84, 1],
          light: 1,
          behind: true,
        }),
      );
    },
    disco({ W, H, size, base, pulse }, age, k) {
      fx.dim(1 - 0.56 * k, 1 - 0.6 * k, 1 - 0.42 * k);
      const s = Math.min(size * 0.27, 96),
        down = smooth(age / 1.3) * k;
      const x = side * Math.min(size * 0.5, W / 2 - s * 0.6),
        y = H / 2 + s - down * Math.max(H * 0.2, H / 2 - (base + size * 1.12) + s);
      fx.put("paper", x, (y + H / 2) / 2 + s * 0.4, 2, Math.max(1, H / 2 - y), {
        color: [0.75, 0.78, 0.9],
        alpha: 0.7,
        behind: true,
      });
      fx.put("glow", x, y, s * 2.7, s * 2.7, {
        color: [0.7, 0.75, 1],
        alpha: (0.25 + 0.22 * pulse) * k,
        light: 1,
        behind: true,
      });
      fx.put("ball", x, y, s, s, { behind: true });
      fx.disco(x, y, Math.max(size, H * 0.42), (0.82 + 0.26 * pulse) * k);
      // Two slow coloured lamps, and a soft swell on the beat (two a second): far below the speed that could trouble anyone.
      const h = age * 0.9;
      fx.light(-size * 0.7, base + size * 0.5, size * 1.1, [0.6 + 0.4 * Math.sin(h), 0.3, 0.9], 0.55 * k);
      fx.light(size * 0.7, base + size * 0.5, size * 1.1, [0.95, 0.5, 0.35 + 0.4 * Math.sin(h + 2)], 0.55 * k);
      once("tune", true, () => synth.disco(18, 0.5));
      const beat = Math.floor(age * 2);
      once("note" + beat, age > 0.5 && age < 9, () =>
        fx.add({
          kind: "sprite",
          sprite: "note",
          x: (beat % 2 ? 1 : -1) * size * between(0.3, 0.52),
          y: base + size * between(0.45, 0.8),
          vx: (beat % 2 ? 1 : -1) * size * 0.1,
          vy: size * 0.32,
          w: size * 0.11,
          sway: size * 0.03,
          swing: 5,
          life: 1.7,
          color: pick(bright),
        }),
      );
    },
    party({ W, H, size, base }, age) {
      for (const [i, at] of [0, 0.5, 2.4, 4.6].entries())
        once("pop" + i, age >= at, () => {
          const dir = i % 2 ? -1 : 1;
          synth.puff();
          synth.crackle(0.3);
          burstOfPaper((-dir * W) / 2, base + size * 0.1, dir, Math.min(size * 1.15, W));
        });
      once("tune", age > 0.15, () => synth.fanfare());
      once("horn", age > 1.5, () => synth.horn());
      once("balloons", true, () => {
        for (let i = 0; i < 11; i++)
          balloon((((i * 0.618) % 1) - 0.5) * W * 0.92, -H / 2 - size * 0.2, size * between(0.24, 0.33), i * 0.4);
      });
    },
    bubbles({ dt, W, H, size }, age) {
      for (const at of [0.2, 2.6]) once("bubbling" + at, age > at, () => synth.bubbles());
      each("bubbles", age < 6 ? 7 : 0, dt, () => {
        const s = size * between(0.08, 0.25) * (rand() < 0.2 ? 1.35 : 1);
        bubble(between(-0.5, 0.5) * W, -H * 0.42, s, between(-14, 14), H * between(0.12, 0.2), 0, rand() < 0.45);
      });
    },
    rainbow({ dt, W, size, base }, age, k) {
      const r = Math.max(size * 0.86, Math.min(W * 0.42, size * 1.02)),
        y = base + size * 0.14;
      const draw = 1.25 * smooth(age / 2.1);
      fx.dim(1 + 0.06 * k, 1 + 0.05 * k, 1 + 0.1 * k);
      fx.put("rainbow", 0, y, r * 2, r * 2, { age: draw, alpha: 0.62 * k, light: 0.55, behind: true });
      const tip = Math.PI * (1 - clamp(draw / 1.1)),
        band = r * 0.8;
      each("glitter", age < 2.2 ? 70 : 16 * k, dt, () => {
        const a = age < 2.2 ? tip : between(0.1, Math.PI - 0.1),
          at = band + between(-0.15, 0.15) * r;
        fx.add({
          kind: "sprite",
          sprite: "star",
          x: Math.cos(a) * at,
          y: y + Math.sin(a) * at,
          vy: -size * between(0.03, 0.2),
          vx: between(-0.1, 0.1) * size,
          w: size * between(0.025, 0.06),
          spin: between(-3, 3),
          life: between(0.7, 1.6),
          color: pick([cream, ...bright]),
          light: 0.5,
          behind: rand() < 0.6,
        });
      });
      once("chimes", age > 0.1, () => synth.harp());
    },
    yay({ t, W, H, size, base }, age, k) {
      fx.dim(1 - 0.4 * k, 1 - 0.38 * k, 1 - 0.2 * k);
      const x = [-0.27, 0.3, -0.1, 0.36, -0.34, 0.12, 0.3, -0.24, 0.02];
      for (const [i, place] of x.entries()) {
        const at = 0.2 + i * 0.72,
          px = place * Math.min(W * 0.95, size * 2.6),
          py = Math.min(base + size * (1.16 + 0.14 * Math.sin(i * 2.4)), H * 0.36);
        once("rocket" + i, age >= at, () => {
          synth.rocket();
          const climb = py - (base + size * 0.2);
          fx.add({
            kind: "streak",
            x: px,
            y: base + size * 0.2,
            vy: climb * 1.42,
            vx: 0.1,
            w: size * 0.025,
            h: size * 0.22,
            life: 0.8,
            drag: 0.35,
            color: [1, 0.78, 0.45],
            light: 1,
            behind: true,
            fadeOut: 0.1,
          });
        });
        once("bang" + i, age >= at + 0.78, () => firework(px, py, Math.min(size * 0.52, W * 0.3), t));
      }
    },
    space({ t, dt, W, H, size, base }, age, k, part) {
      fx.dim(1 - 0.66 * k, 1 - 0.64 * k, 1 - 0.42 * k);
      fx.light(0, base + size * 0.6, size * 1.15, [0.62, 0.66, 1], 0.68 * k);
      once("engine", true, () => synth.rumble());
      for (let i = 0; i < 64; i++) {
        const x = (((i * 0.618) % 1) - 0.5) * W,
          y = (((i * 0.414 + t * 0.006 * (1 + (i % 3))) % 1) - 0.36) * H * 1.1;
        const s = 5 + ((i * 7) % 9);
        fx.put("glow", x, y, s, s, {
          color: i % 4 ? [0.86, 0.92, 1] : cream,
          alpha: k * (0.5 + 0.5 * Math.sin(t * (0.8 + (i % 5) * 0.3) + i)),
          light: 1,
          behind: true,
        });
      }
      const across = (from: number, speed: number) => (from + age * speed) * W;
      const p = Math.min(size * 0.42, W * 0.3);
      fx.put("sprite", across(-0.42, 0.018), base + size * 0.98, p, p, {
        sprite: "saturn",
        alpha: k,
        turn: 0.05 * Math.sin(age),
        behind: true,
      });
      fx.put("sprite", across(0.4, -0.02), base + size * 0.62, p * 0.72, p * 0.72, {
        sprite: "planet",
        alpha: k,
        turn: age * 0.1,
        behind: true,
      });
      // A rocket loops the loop around him.
      const f = (age - 2.6) / 5.2;
      if (f > 0 && f < 1) {
        const a = -Math.PI / 2 - side * f * Math.PI * 2.5,
          rx = Math.min(size * 0.66, W * 0.42),
          ry = size * 0.44;
        const x = rx * Math.cos(a),
          y = base + size * 0.72 + ry * Math.sin(a),
          s = size * 0.2 * swell(f, 1, 0.08, 0.1);
        const vx = side * Math.sin(a) * rx,
          vy = -side * Math.cos(a) * ry,
          turn = Math.atan2(-vx, vy),
          behind = Math.sin(a) > 0.25;
        const long = Math.hypot(vx, vy) || 1;
        fx.put("flame", x - (vx / long) * s * 0.62, y - (vy / long) * s * 0.62, s * 0.36, s * 0.75, {
          turn: turn + Math.PI,
          color: [0.4, 0.68, 1],
          light: 0.8,
          behind,
        });
        fx.put("sprite", x, y, s, s, { sprite: "rocket", turn, behind });
        each("trail", 34, dt, () =>
          ember(x - (vx / long) * s, y - (vy / long) * s, 0, 0, size * 0.03, 0.8, [0.5, 0.75, 1]),
        );
        fx.light(x, y, size * 0.5, [0.5, 0.75, 1], 0.4 * k);
      }
      const float = part < 0 ? 0 : swell(part, partLength, 2.4, 1.6);
      return {
        lift: float * (0.13 + 0.035 * Math.sin(age * 1.5)),
        roll: float * 0.09 * Math.sin(age * 0.95),
      };
    },
    snow({ dt, W, H, size }, age, k) {
      fx.dim(1 - 0.16 * k, 1 - 0.1 * k, 1 + 0.05 * k);
      once("chimes", true, () => synth.sleigh());
      each("flakes", age < 8.5 ? 26 : 0, dt, () => {
        const near = rand(),
          big = rand() < 0.4;
        const s = size * (big ? between(0.05, 0.1) : between(0.02, 0.045)) * (0.6 + near * 0.7);
        fx.add({
          kind: big ? "sprite" : "glow",
          sprite: "flake",
          x: between(-0.55, 0.55) * W,
          y: H * 0.54,
          vx: between(-12, 18),
          vy: -H * between(0.13, 0.22) * (0.6 + near * 0.6),
          w: s,
          spin: between(-1, 1),
          sway: size * 0.06,
          swing: between(0.8, 1.8),
          life: 7,
          color: [0.94, 0.97, 1],
          alpha: 0.5 + near * 0.45,
          behind: near < 0.55,
          fadeOut: 0.1,
        });
      });
    },
    love({ dt, W, size, base, mouth }, age, k, part) {
      once("squeeze", part > 0.7, () => hearts(0, base + size * 0.5, size * 0.09, 16));
      fx.light(mouth.x, base + size * 0.5, size * 1.6, pink, 0.3 * k * (0.8 + 0.2 * Math.sin(age * 4)));
      each("hearts", age < 5.5 ? 9 : 0, dt, () => {
        const s = size * between(0.05, 0.13);
        fx.add({
          kind: "sprite",
          sprite: "heart",
          x: between(-0.5, 0.5) * Math.min(W, size * 2),
          y: base - size * 0.1,
          vy: size * between(0.3, 0.55),
          w: s,
          sway: size * 0.05,
          swing: between(1, 2.4),
          turn: between(-0.25, 0.25),
          life: between(2.4, 3.6),
          color: pick([pink, [1, 0.7, 0.76], [0.95, 0.4, 0.55]]),
          behind: rand() < 0.5,
          fadeIn: 0.15,
        });
      });
      once("chimes", age > 0.2, () => synth.chimes([523, 659, 784, 659, 1047], 0.19));
    },
    night({ t, W, H, size, base }, age, k) {
      fx.dim(1 - 0.56 * k, 1 - 0.52 * k, 1 - 0.28 * k);
      fx.light(0, base + size * 0.5, size * 1.2, [0.6, 0.62, 0.95], 0.4 * k);
      once("chimes", age > 0.3, () => synth.musicbox());
      for (let i = 0; i < 54; i++) {
        const x = (((i * 0.618) % 1) - 0.5) * W,
          y = base + size * 0.45 + ((i * 0.414) % 1) * (H * 0.5 - base - size * 0.45);
        const twinkle = 0.55 + 0.45 * Math.sin(t * (0.7 + (i % 4) * 0.3) + i * 2);
        const s = (i % 6 ? 7 : 15) * (0.8 + 0.4 * twinkle);
        fx.put("glow", x, y, s, s, {
          color: i % 3 ? [0.88, 0.93, 1] : cream,
          alpha: twinkle * clamp(k * 1.7 - (i % 10) * 0.07),
          light: 1,
          behind: true,
        });
      }
      for (const [i, at] of [1.6, 3.4, 5.2, 7.4].entries())
        once("star" + i, age > at, () => {
          const dir = i % 2 ? -1 : 1;
          fx.add({
            kind: "streak",
            x: -dir * W * between(0.2, 0.42),
            y: Math.min(H * 0.4, base + size * between(1.2, 1.4)),
            vx: dir * Math.max(W * 0.5, 380),
            vy: -between(70, 150),
            w: 5,
            h: size * 0.42,
            life: 1.2,
            color: cream,
            light: 1,
            behind: true,
            fadeIn: 0.2,
            fadeOut: 0.5,
          });
        });
    },
  };

  return {
    get playing() {
      return show;
    },
    start(next: Show, time: number) {
      synth.hush();
      show = next;
      began = time;
      side = rand() < 0.5 ? -1 : 1;
      done = new Set();
      onStage = closing = -1;
      solo = null;
    },
    /** Let the show fade away over the next second, as when he is fed in the middle of one. */
    close(time: number) {
      if (closing < 0) closing = time;
      solo = null;
      synth.hush();
    },
    /** One of his moves by itself. */
    act(name: Gesture, time: number) {
      if (show) return;
      solo = { name, began: time };
      done = new Set();
      spray = rand();
    },
    /** Stop at once, wherever it has got to. */
    stop() {
      show = null;
      candles = fireflies = -99;
      solo = null;
      flashes = [];
      spare = {};
      synth.hush();
      fx.clear();
    },
    confetti: burstOfPaper,
    /** A burp made of bubbles. */
    froth(at: Point, size: number) {
      for (let i = 0; i < 20; i++) {
        const a = between(-1.1, 1.1),
          speed = size * between(0.5, 1.5);
        bubble(at.x, at.y, size * between(0.05, 0.17), Math.sin(a) * speed, Math.cos(a) * speed, i * 0.03);
      }
      synth.bubbles();
    },
    /** Light the flames on his horns, or blow them out if they are lit. */
    /** Something flies out of the toy box: never the same thing twice running. */
    toybox(at: Point, size: number, time: number) {
      const what = toys[(turn += 1) % toys.length];
      synth.toybox();
      if (what === "fireflies") return this.fireflies(time, at);
      if (what === "paper") burstOfPaper(at.x, at.y, 0.45, size * 0.8, 50);
      for (let i = 0; i < (what === "bubbles" ? 18 : 0); i++)
        bubble(at.x, at.y, size * between(0.05, 0.16), between(-0.3, 0.7) * size, between(0.5, 1.3) * size, i * 0.05);
      for (let i = 0; i < (what === "balloons" ? 6 : 0); i++)
        balloon(at.x + between(-0.2, 0.25) * size, at.y, size * between(0.16, 0.22), i * 0.16);
    },
    squeeze(at: Point, size: number) {
      synth.squeak();
      hearts(at.x, at.y, size * 0.07, 9);
    },
    candles(time: number) {
      const lit = time - candles < 7;
      candles = lit ? Math.min(candles, time - 5.2) : time;
      puffed = false;
      if (!lit) synth.ignite();
    },
    fireflies(time: number, from: Point) {
      fireflies = time;
      flyFrom = from;
      synth.shimmer();
    },
    /** A spicy worry: the note burns, his ears steam, then out it comes. u is seconds since feeding. */
    spicy(stage: Stage, u: number, note: Point | null, noteSize: number, turned: number) {
      const { t, dt, size, mouth, ears } = stage;
      once("catch", u > 0.5, () => {
        synth.ignite();
        synth.crackle(0.9);
      });
      once("kettle", u > 2, () => synth.kettle(1.6));
      if (note && u > 0.5) {
        const k = smooth((u - 0.5) / 0.3),
          s = noteSize * k;
        // Three tongues of different heights, each flickering in its own time.
        for (const [i, [dx, w, h]] of (
          [
            [-0.34, 0.8, 1.4],
            [0.36, 0.75, 1.7],
            [0.02, 1.15, 2.4],
          ] as const
        ).entries()) {
          const tall = s * h * flicker(t, i + 3);
          fx.put("flame", note.x + dx * s, note.y - s * 0.35 + tall * 0.5, s * w, tall, {
            color: fireColor,
            light: 0.45,
            seed: 0.2 + i * 0.29,
            bend: -dx * 0.25,
          });
        }
        fx.put("halo", note.x, note.y + s * 0.4, s * 5.5, s * 5.5, { color: fireColor, alpha: 0.5 * k, light: 1 });
        fx.light(note.x, note.y, size * 1.2, fireColor, 0.6 * k);
        each("note", 60 * k, dt, () =>
          ember(note.x + between(-0.4, 0.4) * s, note.y, between(-40, 40), between(20, 130), size * 0.028, 0.9),
        );
        each("noteSmoke", 7 * k, dt, () => smoke(note.x, note.y + s * 0.6, size * 0.14, 0, 0.4));
      }
      if (u > 1.4 && u < 3.7) {
        // Steam from both ears, in time with his chewing, and a glow behind his teeth.
        each("steam", 16 * pulse((u - 1.4) % 0.72, 0.5), dt, () =>
          ears.forEach((ear, i) => {
            const d = i ? 1 : -1;
            fx.add({
              kind: "smoke",
              x: ear.x,
              y: ear.y,
              vx: d * size * between(0.4, 0.75),
              vy: size * between(0.05, 0.25),
              w: size * 0.05,
              grow: 4,
              drag: 1.8,
              heat: 0.4,
              cools: 0.8,
              rise: size * 1.2,
              life: between(0.6, 1),
              color: [0.95, 0.93, 0.97],
              alpha: 0.5,
              fadeOut: 0.8,
            });
          }),
        );
        const hot = smooth((u - 1.6) / 1.8) * (0.8 + 0.2 * Math.sin(t * 13));
        fx.put("glow", mouth.x, mouth.y, size * 0.34, size * 0.22, { color: fireColor, alpha: 0.42 * hot, light: 1 });
        fx.light(mouth.x, mouth.y, size * 0.6, [1, 0.32, 0.2], 0.4 * hot);
      }
      const { flame, after } = breath(u - 3.7);
      once("spit", flame > 0, () => synth.fire(1.45));
      breathe(stage, flame, turned * (1.24 + 0.13 * Math.sin((u - 3.7) * 5)));
      once("ring", after > 0, () => {
        synth.puff();
        fx.add({
          kind: "ring",
          x: mouth.x,
          y: mouth.y,
          vx: turned * size * 0.16,
          vy: size * 0.34,
          w: size * 0.1,
          h: size * 0.08,
          grow: 5.2,
          drag: 0.5,
          life: 2.1,
          color: [0.8, 0.77, 0.85],
          alpha: 0.62,
          fadeIn: 0.05,
          fadeOut: 0.7,
        });
      });
      each("after", after > 0 && u < 6 ? 9 : 0, dt, () =>
        smoke(mouth.x, mouth.y + size * 0.02, size * 0.13, 0, 0.44, 0.7),
      );
    },
    /** Before each spicy meal. */
    fresh() {
      done = new Set();
      spare = {};
    },
    frame(stage: Stage, props: Prop[]): Cue {
      const { t, size, base, mouth, nose, horns } = stage;
      let cue: Cue = { lift: 0, roll: 0 };
      fx.dim(1, 1, 1);
      fx.disco(0, 0, 1, 0);
      if (show && closing >= 0 && t - closing > 0.8) show = null;
      if (show) {
        const age = t - began,
          { name, after, loop } = parts[show];
        if (onStage < 0 && closing < 0 && stage.free && age >= after) {
          // On he comes. A move that goes round fills whatever is left of the show.
          onStage = t;
          partLength = 4 + (loop ? 2 * Math.max(1, Math.floor((showLength[show] - age - 4) / 2)) : 0);
        }
        const part = onStage < 0 ? -1 : t - onStage;
        const length = Math.max(showLength[show], onStage < 0 ? age + 5 : onStage - began + partLength + 0.4);
        if (age >= length) show = null;
        else {
          muffled = closing >= 0;
          fx.share(muffled ? 1 - smooth((t - closing) / 0.8) : 1);
          cue = { ...cue, ...scenes[show](stage, age, swell(age, length, 0.9, 1.3), part) };
          if (part >= 0 && part < partLength) cue.act = { name, t: loopTime(part, partLength) };
          if (muffled) cue = { lift: cue.lift * (1 - smooth((t - closing) / 0.8)), roll: 0 };
          muffled = false;
          fx.share(1);
        }
      }
      if (solo && t - solo.began > 4) solo = null;
      if (solo && !cue.act) {
        const at = t - solo.began;
        cue.act = { name: solo.name, t: at };
        // A tickled nose: there is no knowing what comes out.
        if (solo.name === "sneeze")
          once("achoo", at > 1.24, () => {
            if (spray < 0.34) {
              synth.crackle(0.5);
              for (let i = 0; i < 26; i++) {
                const a = between(-1.5, 1.5) + Math.PI,
                  speed = size * between(0.5, 1.9);
                ember(nose.x, nose.y, Math.sin(a) * speed, Math.cos(a) * speed * 0.5, size * between(0.03, 0.06), 1.3);
              }
            } else if (spray < 0.67)
              for (let i = 0; i < 12; i++)
                bubble(nose.x, nose.y, size * between(0.05, 0.14), between(-1, 1) * size, between(-0.2, 0.6) * size);
            else burstOfPaper(nose.x, nose.y, spray < 0.84 ? 1 : -1, size * 0.6, 34);
          });
      }
      flashes = flashes.filter((flash) => {
        const f = (t - flash.t) / 0.9;
        fx.light(flash.x, flash.y, flash.r * 5, flash.color, 0.62 * smooth(f / 0.12) * (1 - clamp(f)) ** 2);
        return f < 1;
      });

      const burning = t - candles;
      if (burning < 7) {
        const k = smooth(burning / 0.35) * (burning > 5.7 ? 1 - smooth((burning - 5.7) / 0.12) : 1);
        const gust = pulse(burning - 5.35, 0.7);
        horns.forEach((horn, i) => {
          // They catch with a flare, then settle.
          const flare = 1 + 0.55 * pulse(burning - 0.12, 0.6);
          candle(`horn${i}`, stage, horn, size * 0.17 * k * flare, i, (i ? -1.1 : 1.1) * gust);
        });
        if (burning > 5.7 && !puffed) {
          puffed = true;
          synth.blow();
          for (const horn of horns) {
            for (let i = 0; i < 4; i++) smoke(horn.x, horn.y + i * size * 0.02, size * 0.11, 0, 0.3, 0.45);
            for (let i = 0; i < 7; i++)
              ember(horn.x, horn.y, size * between(-0.25, 0.25), size * between(0.05, 0.4), size * 0.02, 0.9);
          }
        }
        if (!cue.act && burning > 3.9) cue.act = { name: "snuff", t: burning - 3.9 };
      }

      const flying = t - fireflies;
      if (flying < 14)
        for (let i = 0; i < 13; i++) {
          const k = swell(flying - i * 0.16, 13 - i * 0.16, 1.2, 1.5),
            far = smooth((flying - i * 0.16) / 3.5);
          if (k <= 0) continue;
          const a = i * 2.4 + flying * (0.32 + (i % 4) * 0.09);
          const x = flyFrom.x * (1 - far) + far * stage.W * 0.42 * Math.sin(a) + 14 * Math.sin(flying * 3 + i * 5),
            y =
              flyFrom.y * (1 - far) +
              far * (base + size * (0.62 + 0.5 * Math.sin(a * 1.31 + i))) +
              12 * Math.cos(flying * 2.6 + i * 3);
          firefly(x, y, size * 0.075, k * (0.62 + 0.38 * Math.sin(flying * 3 + i * 1.9)), i % 2 === 0);
        }

      // Pieces that belong to a gesture, placed on him by body lengths (see idle.ts).
      const spots = { hornL: horns[0], hornR: horns[1], mouth, nose, base: { x: 0, y: base } };
      for (const { symbol, x, y, size: s, opacity, rotation, at } of props) {
        const spot = spots[at ?? "base"],
          px = spot.x + x * size,
          py = spot.y + y * size,
          w = s * size;
        if (opacity <= 0 || w <= 0) continue;
        switch (symbol) {
          case "flame":
            candle(at ?? "base", stage, { x: px, y: py }, w * opacity, at === "hornR" ? 1 : 0, rotation);
            break;
          case "fireball":
            fx.put("puff", px, py, w, w, { color: fireColor, age: 1 - opacity, light: 0.7, turn: rotation, seed: x });
            fx.light(px, py, size * 0.8, fireColor, 0.5 * opacity);
            break;
          case "smoke":
            fx.put("smoke", px, py, w, w, { color: ash, alpha: 0.42 * opacity, turn: rotation, seed: rotation });
            break;
          case "bubble":
            fx.put("bubble", px, py, w, w, { alpha: opacity, seed: rotation });
            break;
          case "firefly":
            firefly(px, py, w, opacity, false);
            fx.light(px, py, size * 0.4, [0.9, 1, 0.45], 0.14 * opacity);
            break;
          case "flake":
          case "star":
            fx.put("sprite", px, py, w, w, {
              sprite: symbol as Sprite,
              alpha: opacity,
              turn: rotation,
              color: symbol === "star" ? [1, 0.84, 0.42] : undefined,
            });
            break;
        }
      }
      return cue;
    },
  };

  /** A live flame on a wick, s tall, with the light, halo and sparks it throws. */
  function candle(key: string, stage: Stage, at: Point, s: number, seed: number, gust = 0) {
    if (s < 1) return;
    const { t, dt, size } = stage,
      { bend, vy } = follow(key, at, stage, gust),
      strength = flicker(t, seed),
      // Blown over, it lies lower. Dropping stretches it, and rising squashes it.
      tall =
        s * 1.3 * strength * (1 - 0.35 * Math.min(1, Math.abs(bend))) * (1 - Math.max(-0.3, Math.min(0.3, vy * 0.25))),
      wide = s * 0.74 * (0.75 + 0.25 * strength),
      { x, y } = at,
      lean = bend * tall * 0.3;
    fx.put("halo", x + lean, y + tall * 0.42, s * 4.2, s * 4.2, { color: fireColor, alpha: 0.4 * strength, light: 1 });
    fx.put("flame", x, y + tall * 0.5, wide, tall, {
      color: fireColor,
      light: 0.4,
      seed: (seed * 0.37 + 0.11) % 1,
      age: 1,
      bend,
    });
    each(`spark ${key}`, 3.5 + 14 * Math.min(1, Math.abs(bend)), dt, () =>
      ember(
        x + lean + between(-0.12, 0.12) * s,
        y + tall * between(0.45, 0.8),
        size * (between(-0.06, 0.06) + bend * 0.25),
        size * between(0.12, 0.32),
        size * between(0.012, 0.022),
        between(0.6, 1.3),
      ),
    );
    // The light it casts moves with it.
    fx.light(x + lean, y + tall * 0.4, size * 0.75, fireColor, 0.36 * Math.min(1, s / (size * 0.12)) * strength ** 1.5);
  }
  function firefly(x: number, y: number, s: number, glow: number, behind: boolean) {
    // Painted, not just light, or it would vanish against his fur.
    fx.put("glow", x, y, s * 1.7, s * 1.7, { color: [0.62, 0.85, 0.05], alpha: glow, behind });
    fx.put("glow", x, y, s * 0.8, s * 0.8, { color: [0.95, 1, 0.5], alpha: glow, light: 0.9, behind });
    fx.put("glow", x, y, s * 3, s * 3, { color: [0.72, 0.95, 0.35], alpha: glow * 0.3, light: 1, behind });
  }
}
export type Shows = ReturnType<typeof makeShows>;
