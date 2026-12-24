import { pulse, shuffleBag } from "./surprises";
import { hold, mix, smooth } from "./motion";
import { theme } from "./music";
export const gestures = [
  "twirl",
  "stand",
  "rub",
  "adjust",
  "yawn",
  "sneeze",
  "toes",
  "satchel",
  "doze",
  "feather",
  "kiss",
  "comet",
  "listen",
  "hum",
  "candles",
  "hiccup",
  "firefly",
  "bubble",
  "juggle",
  "dance",
  "peekaboo",
] as const;
// His part in the shows (see shows.ts). He never does these by himself.
export const acts = ["disco", "roar", "startle", "cheer", "float", "catch", "hug", "snuff"] as const;
/** Moves that keep time with his theme. */
export const inTime: readonly (string | null)[] = ["dance", "hum"];
// His weight takes a moment to follow, so he starts each move this much before the beat it lands on.
const LEAD = 0.1;
/** How long to wait before starting one of those, so that he comes down on the beat. `beat` counts them as they are heard. */
export function beatWait(beat: number | null) {
  if (beat === null) return 0;
  const early = 0.5 - LEAD / theme.beat - beat;
  return (early - Math.floor(early)) * theme.beat;
}
export type Gesture = (typeof gestures)[number] | (typeof acts)[number] | "tip" | "stretch" | "curious" | "wave";
export type Spot = "base" | "mouth" | "nose" | "hornL" | "hornR";
export type Prop = {
  symbol: string;
  x: number;
  y: number;
  size: number;
  opacity: number;
  rotation: number;
  /** What x and y are measured from: where he sits, unless it says otherwise. */
  at?: Spot;
};
export const chooseIdle = () => shuffleBag<Gesture>([...gestures, "tip", "stretch", "curious", "wave"]);

// Now and then he yawns in his sleep. Gives the age of the yawn, or null.
export function sleepYawnClock(random = Math.random) {
  let next: number | undefined, started: number | undefined;
  return (enabled: boolean, time: number) => {
    if (!enabled) {
      next = started = undefined;
      return null;
    }
    next ??= time + 6 + random() * 6;
    if (time >= next) {
      started = time;
      next = time + 22 + random() * 20;
    }
    return started !== undefined && time - started < 4 ? time - started : null;
  };
}

// Offsets from the resting pose. Angles are radians, distances are art pixels
// and everything else runs from 0 to 1. The springs in monster.js turn these
// targets into weight, overlap and follow-through.
type Offsets = ReturnType<typeof rest>;
const rest = () => ({
  /** Whole turns on the spot. */
  spin: 0,
  stand: 0,
  step: 0,
  brace: 0,
  rub: 0,
  cover: 0,
  lips: 0,
  hug: 0,
  yawn: 0,
  bag: 0,
  tip: 0,
  hat: 0,
  tilt: 0,
  nod: 0,
  turn: 0,
  lift: 0,
  lean: 0,
  squash: 0,
  belly: 0,
  armL: 0,
  armR: 0,
  curl: 0,
  wag: 0,
  earL: 0,
  earR: 0,
  toesL: 0,
  toesR: 0,
  spread: 0,
  wind: 0,
  jaw: 0,
  wide: 0,
  ooh: 0,
  smile: 0,
  puff: 0,
  scrunch: 0,
  lids: 0,
  low: 0,
  joy: 0,
  brow: 0,
  worry: 0,
  pupil: 0,
  watch: 0,
  lookX: 0,
  lookY: 0,
  props: [] as Prop[],
});
/** How long a routine takes, in seconds. */
export const lasts = (name: Gesture | null) => (name === "twirl" ? 8.2 : name === "dance" ? 5.8 : 4);
// From 0 to 1 at a steady pace, easing in and out over `ease` seconds.
function glide(t: number, from: number, to: number, ease: number) {
  const x = Math.min(to - from, Math.max(0, t - from)),
    long = to - from,
    ramp = (u: number) => (u <= 0 ? 0 : u < ease ? (u * u) / (2 * ease) : u - ease / 2);
  return (ramp(x) - (x > long - ease ? (x - long + ease) ** 2 / (2 * ease) : 0)) / (long - ease);
}
// Turning on his own two feet: a foot stays where it is on the rug while the rest of him goes on
// round, then steps ahead. `turn` is how far it points away from the way he faces.
const STRIDE = Math.PI / 3;
export function footfall(facing: number, i: number) {
  const at = facing / STRIDE + i / 2,
    whole = Math.floor(at),
    going = Math.min(1, Math.max(0, (at - whole - 0.52) / 0.46));
  return {
    turn: facing ? (whole + smooth(going) - at + i / 2) * STRIDE : 0,
    lift: facing ? Math.sin(Math.PI * going) : 0,
  };
}
// Down onto the rug again, from `t` = 0 to 1.1: knees bend and his weight goes back, paws feel for
// the floor, he lets go for the last bit, and his feet come up as he lands with a bounce.
function sitDown(p: Offsets, t: number) {
  const squat = hold(t, 0, 0.74, 0.42, 0.2),
    land = pulse(t - 0.74, 0.34),
    after = pulse(t - 0.84, 0.26);
  p.stand *= 1 - 0.46 * smooth(t, 0.04, 0.54) - 0.54 * Math.min(1, Math.max(0, (t - 0.46) / 0.3)) ** 2;
  p.brace += hold(t, 0.28, 1.1, 0.3, 0.26);
  p.squash += -0.045 * squat - 0.1 * land;
  p.lift += -16 * squat - 26 * land;
  p.nod += 0.17 * squat - 0.07 * after;
  p.armL += 0.5 * hold(t, 0, 0.56, 0.26);
  p.armR += 0.5 * hold(t, 0, 0.56, 0.26);
  p.belly += 0.6 * land;
  p.toesL += 0.55 * pulse(t - 0.78, 0.3);
  p.toesR += 0.55 * pulse(t - 0.8, 0.3);
  p.lids = Math.max(p.lids, 0.7 * land);
  p.ooh += 0.24 * land;
  const down = hold(t, 0.02, 0.8, 0.2);
  p.lookY = mix(p.lookY, 0.8, down);
  p.watch = Math.max(p.watch, down);
}
export function gesture(name: Gesture | null, t: number) {
  const p = rest();
  if (t < 0 || t > lasts(name)) return p;
  const wave = (start: number, duration: number) => pulse(t - start, duration);
  const prop = (symbol: string, x: number, y: number, size: number, opacity = 1, rotation = 0, at?: Spot) =>
    p.props.push({ symbol, x, y, size, opacity, rotation, at });
  const look = (x: number, y: number, k: number) => {
    p.lookX = x;
    p.lookY = y;
    p.watch = k;
  };
  const arc = wave(0, 3);
  switch (name) {
    case "stand": {
      // Both paws on the rug, push up, shuffle proudly, then feel for the
      // floor again and plop back down.
      const push = wave(0, 0.96),
        dance = hold(t, 1.25, 2.75, 0.3),
        proud = hold(t, 0.46, 3.86, 0.6);
      p.brace = push;
      p.stand = smooth(t, 0.46, 1.06);
      p.squash = -0.07 * push + 0.07 * wave(0.62, 0.6);
      p.step = Math.sin((t - 1.2) * 7) * dance;
      p.lean = 12 * p.step;
      p.tilt = -0.05 * Math.sin((t - 1.2) * 7) * dance;
      p.nod = 0.2 * push - 0.07 * proud;
      p.lift = -34 * push;
      p.armL = p.armR = 0.24 * dance + 0.5 * wave(0.86, 0.7);
      p.brow = 0.6 * proud;
      p.smile = 0.35 * proud;
      p.joy = hold(t, 1.75, 2.65);
      p.lids = p.joy;
      p.jaw = 0.32 * hold(t, 1.75, 2.55);
      p.wide = 0.2;
      look(0, 0.8, Math.min(1, p.brace));
      sitDown(p, t - 2.88);
      break;
    }
    case "twirl": {
      // Up on his feet, a wind-up, one slow turn so we can see all of him, a
      // quick one for fun, then a big stretch: ta-da!
      const push = wave(0, 0.92),
        windup = hold(t, 0.98, 1.5, 0.34, 0.24),
        slow = glide(t, 1.36, 4.5, 0.5),
        fast = glide(t, 4.36, 5.56, 0.42),
        going = hold(t, 1.4, 5.5, 0.4, 0.36),
        tada = hold(t, 5.46, 7, 0.24, 0.42),
        trot = Math.sin(t * 11);
      p.spin = slow + fast;
      p.brace = push;
      p.stand = smooth(t, 0.42, 1);
      p.turn = -0.3 * windup;
      p.lean = -9 * windup;
      p.lift = -20 * push + 3 * Math.abs(trot) * going + 16 * tada;
      p.squash = -0.06 * push - 0.05 * windup + 0.02 * going - 0.09 * wave(5.36, 0.3) + 0.075 * tada;
      p.tilt = -0.06 * windup + 0.05 * Math.sin(t * 4) * going + 0.05 * tada;
      p.nod = 0.15 * push - 0.1 * tada;
      p.armL = (1.02 + 0.12 * Math.sin(t * 5)) * going + 1.62 * tada - 0.1 * windup;
      p.armR = (1.02 - 0.12 * Math.sin(t * 5)) * going + 1.62 * tada + 0.2 * windup;
      p.curl = 0.22 * going + 0.3 * tada;
      p.smile = 0.35 * smooth(t, 0.8, 1.3) * (1 - smooth(t, 7.3, 8.1)) + 0.25 * tada;
      p.jaw = 0.22 * going + 0.55 * tada;
      p.brow = 0.6 * windup + 0.4 * going + 0.6 * tada;
      p.lids = p.joy = hold(t, 5.66, 6.9, 0.2);
      p.earL = p.earR = 0.5 * going;
      p.wind = 0.8 * going;
      p.belly = 0.5 * wave(5.5, 0.34);
      look(0, 0, going);
      sitDown(p, t - 7);
      break;
    }
    case "rub": {
      p.rub = hold(t, 0.05, 3.3, 0.6, 0.6);
      const k = hold(t, 0.55, 2.85, 0.2);
      p.tilt = 0.05 * Math.sin(t * 9) * k;
      p.nod = 0.13 * p.rub;
      p.lids = hold(t, 0.3, 3.05, 0.25, 0.35) + 0.5 * wave(3.15, 0.3);
      p.scrunch = 0.55 * k;
      p.ooh = 0.16 * k;
      p.worry = 0.4 * p.rub;
      p.curl = 0.5 * p.rub;
      break;
    }
    case "adjust":
      p.bag = wave(0.22, 1.16) + 0.78 * wave(1.35, 0.98) - 0.29 * wave(2.21, 0.51);
      p.nod = 0.15 * arc;
      p.tilt = 0.12 * arc;
      p.lean = -8 * arc;
      p.brow = 0.3 * arc;
      p.smile = 0.3 * wave(2.2, 1.6);
      look(-0.75, 0.95, hold(t, 0.1, 2.5));
      break;
    case "yawn": {
      // Paws drift up by his ears, a huge breath in, then he melts.
      const gape = hold(t, 0.4, 2.65, 0.95, 0.7),
        reach = hold(t, 0.3, 3.05, 1, 0.95);
      p.yawn = gape;
      p.jaw = 0.94 * gape;
      p.wide = -0.24 * gape;
      p.lids = hold(t, 0.3, 3.15, 0.65, 0.5) + 0.85 * wave(3.25, 0.3);
      p.scrunch = 0.5 * hold(t, 1, 2.4, 0.4);
      p.nod = 0.05 * wave(0, 0.8) - 0.19 * gape + 0.09 * wave(2.6, 1.3);
      p.lift = 17 * gape - 7 * wave(2.7, 1.2);
      p.armL = 1.88 * reach;
      p.armR = 1.8 * hold(t, 0.4, 3.15, 1, 0.95);
      p.curl = 0.3 * gape + 0.08 * Math.sin(t * 19) * hold(t, 1.4, 2.2);
      p.squash = 0.05 * gape - 0.04 * wave(2.6, 1);
      p.spread = 0.6 * gape;
      p.earL = p.earR = -0.4 * gape + 0.6 * wave(2.7, 1.1);
      p.wind = 0.5 * wave(2, 1.5);
      p.worry = 0.6 * gape;
      p.brow = 0.5 * gape;
      break;
    }
    case "sneeze": {
      const inhale = hold(t, 0.1, 1.24, 0.95, 0.06),
        achoo = Math.max(0, Math.exp(-(t - 1.22) * 5)) * (t > 1.22 ? 1 : 0);
      const tickle = Math.sin(t * 26) * inhale;
      p.nod = -0.2 * inhale + 0.36 * achoo;
      p.lift = 12 * inhale - 17 * achoo;
      p.squash = 0.05 * inhale - 0.11 * achoo;
      p.hat = achoo * 1.5;
      p.wind = achoo * 3.4 + 0.2 * inhale;
      p.armL = p.armR = 0.3 * inhale + 0.85 * achoo;
      p.lids = Math.max(0.55 * inhale + 0.1 * tickle, t > 1.18 ? 1 - smooth(t, 1.75, 2.1) : 0);
      p.scrunch = Math.max(0.35 * inhale, t > 1.18 ? 1 - smooth(t, 1.6, 1.95) : 0);
      p.ooh = 0.42 * inhale + 0.15 * wave(2.2, 1.1);
      p.jaw = 0.8 * achoo;
      p.wide = -0.3 * achoo;
      p.earL = p.earR = -0.9 * achoo + 0.3 * inhale;
      p.worry = 0.8 * inhale;
      p.brow = 0.7 * wave(1.95, 1.5);
      p.tilt = 0.09 * Math.sin((t - 2) * 13) * hold(t, 2, 2.7, 0.1, 0.4);
      for (let i = 0; i < 9; i++) {
        const f = (t - 1.24 - (i % 3) * 0.03) / 0.74;
        if (f > 0 && f < 1)
          prop(
            i % 3 ? "✧" : "✦",
            (i - 4) * 0.12 * (1 - (1 - f) ** 2),
            0.53 + 0.15 * Math.sin(i * 2) * f - 0.24 * f * f,
            0.05 + 0.03 * ((i * 7) % 3),
            1 - f,
            f * 3 + i,
          );
      }
      break;
    }
    case "toes": {
      const k = hold(t, 0.1, 2.9, 0.4);
      p.toesL = k * Math.sin(t * 9);
      p.toesR = k * Math.sin(t * 9 + 2.1);
      p.spread = 0.6 * k * Math.sin(t * 13);
      p.tilt = 0.06 * k * Math.sin(t * 4.5);
      p.nod = 0.15 * k;
      p.smile = 0.4 * k;
      p.jaw = 0.13 * hold(t, 1.4, 2.8);
      look(0.5 * Math.sin(t * 4.5), 1, k);
      break;
    }
    case "satchel":
      p.tilt = arc * 0.18;
      p.nod = arc * 0.12;
      p.bag = 0.3 * wave(0, 0.8);
      p.brow = 0.8 * arc;
      p.ooh = 0.24 * wave(0.5, 1.9);
      p.pupil = 0.5 * arc;
      p.smile = 0.4 * wave(2, 2);
      look(-0.7, 0.9 - 1.5 * smooth(t, 0.5, 2.2), hold(t, 0, 2.9));
      for (let i = 0; i < 6; i++) {
        const f = (t - i * 0.24) / 1.75;
        if (f > 0 && f < 1)
          prop(
            i % 2 ? "✧" : "✦",
            -0.26 - 0.18 * Math.sin(f * 3) + 0.05 * Math.sin(i * 2 + f * 9),
            0.29 + 0.62 * f,
            (0.06 + 0.016 * (i % 3)) * Math.sin(Math.PI * f),
            1,
            f * 2 + i,
          );
      }
      break;
    case "doze": {
      // Lids sink in stages, the chin drops, then he catches himself.
      const drop = smooth(t, 0.7, 2.05) * (t < 2.2 ? 1 : 0),
        startle = hold(t, 2.2, 3, 0.05, 0.6);
      p.lids =
        t < 2.2
          ? 0.45 * smooth(t, 0, 0.5) - 0.2 * wave(0.55, 0.5) + 0.6 * smooth(t, 0.9, 1.5)
          : wave(2.95, 0.22) + wave(3.25, 0.22);
      p.lift = -19 * drop + 26 * startle;
      p.nod = 0.24 * drop - 0.1 * startle;
      p.tilt = -0.21 * drop + 0.14 * Math.sin((t - 2.5) * 15) * hold(t, 2.5, 3.2, 0.1, 0.5);
      p.squash = -0.03 * drop + 0.05 * startle;
      p.armL = p.armR = 0.95 * hold(t, 2.2, 2.75, 0.06, 0.45);
      p.ooh = 0.2 * drop + 0.72 * hold(t, 2.2, 2.85, 0.05, 0.4);
      p.brow = 1.2 * startle - 0.3 * drop;
      p.pupil = -0.7 * startle;
      p.hat = 0.8 * wave(2.2, 0.25);
      p.earL = p.earR = startle - 0.4 * drop;
      p.smile = 0.4 * wave(3, 1);
      break;
    }
    case "feather": {
      const f = Math.min(1, t / 2.4),
        inhale = wave(1.75, 0.75),
        puff = hold(t, 2.36, 2.95, 0.06, 0.3);
      const x = 0.29 * (1 - f) * Math.cos(t * 4) + Math.max(0, t - 2.45) * 0.5,
        y = 1.15 - 0.5 * f + Math.max(0, t - 2.45) * 0.42;
      p.nod = -0.1 * hold(t, 0, 2.2) - 0.05 * inhale + 0.1 * puff;
      p.puff = 0.8 * inhale;
      p.ooh = 0.42 * puff;
      p.lift = 6 * inhale - 5 * puff;
      p.wind = 0.8 * puff;
      p.earL = p.earR = 0.5 * puff;
      p.brow = 0.6 * hold(t, 0.1, 2.9);
      p.smile = 0.5 * wave(2.9, 1.1);
      look(x * 3.2, (0.6 - y) * 2.4, hold(t, 0, 3.6));
      prop("feather", x, y, 0.15, Math.min(1, t * 4, Math.max(0, 3.5 - t) * 2), 0.8 * Math.sin(t * 4));
      break;
    }
    case "kiss": {
      const f = (t - 0.92) / 1.7,
        pucker = hold(t, 0.25, 1.05, 0.3, 0.16);
      p.ooh = 0.24 * pucker + 0.12 * wave(0.9, 0.3);
      p.lids = hold(t, 0.35, 1.2, 0.2, 0.25);
      p.joy = 0.7 * p.lids;
      p.lids = Math.max(p.lids, hold(t, 1.7, 2.9, 0.25));
      p.joy = Math.max(p.joy, hold(t, 1.7, 2.9, 0.25));
      p.tilt = -0.12 * arc;
      p.nod = 0.1 * pucker - 0.08 * wave(0.9, 0.7);
      p.lift = 6 * wave(0.85, 0.5);
      // Paw to his lips, then the kiss goes out with it.
      p.lips = hold(t, 0.1, 1.2, 0.42, 0.3);
      p.armR = 1.15 * hold(t, 0.92, 2.5, 0.34, 0.6);
      p.curl = 0.35 * hold(t, 0.92, 2.3, 0.3);
      p.smile = 0.5 * wave(1.4, 2.2);
      p.pupil = 0.5 * arc;
      if (f > 0 && f < 1)
        prop(
          "♥",
          0.37 * Math.sin(f * 2),
          0.55 + 0.52 * f,
          0.05 + 0.16 * f,
          Math.min(1, (1 - f) * 4),
          -0.2 + 0.25 * Math.sin(f * 9),
        );
      break;
    }
    case "comet": {
      const f = t / 2.7;
      p.brow = 0.9 * hold(t, 0, 2.9);
      p.ooh = 0.34 * hold(t, 0.3, 2.3);
      p.pupil = 0.4 * arc;
      p.smile = 0.5 * wave(2.2, 1.7);
      p.armR = 0.3 * wave(0.4, 2);
      look((f - 0.5) * 3, -1.1, hold(t, 0, 2.8, 0.15, 0.4));
      // A bright head with a tail of fading light close behind it.
      for (let i = 13; i >= 0; i--) {
        const a = f - i * 0.011;
        if (a > 0 && a < 1)
          prop(
            i ? "glow" : "✦",
            a - 0.5,
            0.89 + 0.22 * Math.sin(a * Math.PI),
            i ? 0.105 - i * 0.0062 : 0.12,
            i ? 0.8 * (1 - i / 14) : 1,
            i ? 0 : a * 4,
          );
      }
      break;
    }
    case "listen": {
      const k = hold(t, 0, 2.9, 0.35);
      p.earL = k * (0.65 + 0.35 * Math.sin(t * 13) * hold(t, 0.4, 1.4));
      p.earR = k * (0.3 + 0.45 * Math.sin(t * 13) * hold(t, 1.4, 2.4));
      p.tilt = 0.21 * k;
      p.turn = 0.12 * k;
      p.armL = 0.2 * k;
      p.brow = 0.6 * k;
      p.ooh = 0.13 * hold(t, 0.4, 2);
      p.smile = 0.3 * wave(2.4, 1.5);
      look(-0.9 * hold(t, 0.4, 1.5) + 0.9 * hold(t, 1.5, 2.6), -0.35, k);
      break;
    }
    case "hum": {
      const k = hold(t, 0.05, 3, 0.4),
        beat = Math.sin((t * Math.PI) / theme.beat);
      p.tilt = 0.14 * beat * k;
      p.lean = -13 * beat * k;
      p.lift = 5 * Math.abs(beat) * k;
      p.squash = 0.018 * Math.cos((t * 2 * Math.PI) / theme.beat) * k;
      p.armL = k * (0.28 + 0.2 * beat);
      p.armR = k * (0.28 - 0.2 * beat);
      p.toesL = 0.5 * k * Math.max(0, beat);
      p.toesR = 0.5 * k * Math.max(0, -beat);
      p.lids = p.joy = hold(t, 0.35, 2.8, 0.25);
      p.smile = 0.5 * k;
      for (let i = 0; i < 4; i++) {
        const f = (t - 0.36 * i) / 1.65;
        if (f > 0 && f < 1)
          prop(
            i % 2 ? "♫" : "♪",
            (0.16 + f * 0.25) * (i % 2 ? 1 : -1),
            0.56 + f * 0.47,
            0.12,
            Math.sin(f * Math.PI),
            beat * 0.2,
          );
      }
      break;
    }
    case "tip": {
      p.tip = hold(t, 0, 1.95, 0.5, 0.5);
      p.nod = 0.13 * wave(0.45, 0.9);
      p.tilt = -0.1 * p.tip;
      p.smile = 0.5 * p.tip;
      p.lids = p.joy = hold(t, 0.55, 1.3, 0.18);
      break;
    }
    case "stretch": {
      const k = hold(t, 0.15, 2.4, 0.75, 0.55);
      p.armL = 2.15 * k;
      p.armR = 2.05 * hold(t, 0.25, 2.5, 0.75, 0.55);
      p.curl = 0.45 * k + 0.12 * Math.sin(t * 20) * hold(t, 1.1, 1.8);
      p.lift = 15 * k;
      p.nod = -0.13 * k;
      p.squash = -0.05 * wave(0, 0.5) + 0.075 * k - 0.05 * wave(2.2, 0.6);
      p.lids = hold(t, 0.6, 2.2, 0.35);
      p.scrunch = 0.6 * hold(t, 0.95, 1.95, 0.25);
      p.toesL = p.toesR = 0.8 * k;
      p.spread = 0.8 * k;
      p.lean = 9 * Math.sin(t * 3) * k;
      p.smile = 0.5 * wave(2, 1.8);
      break;
    }
    case "curious": {
      const k = hold(t, 0, 2.3, 0.35);
      p.tilt = 0.2 * k * (1 - 1.7 * smooth(t, 1.05, 1.35));
      p.lift = 7 * k;
      p.brow = 0.75 * k;
      p.earL = 0.55 * hold(t, 0.1, 1.2);
      p.earR = 0.55 * hold(t, 1.1, 2.2);
      p.pupil = 0.35 * k;
      p.ooh = 0.11 * hold(t, 0.3, 1.9);
      look(0, 0, k);
      break;
    }
    case "wave": {
      const k = hold(t, 0.05, 2.45, 0.42, 0.5);
      // From the elbow, with the shoulder only just joining in.
      const swing = Math.sin((t - 0.4) * 12) * hold(t, 0.4, 2.15, 0.25);
      p.armR = (1.72 + 0.05 * swing) * k;
      p.wag = 0.4 * swing;
      p.curl = 0.3 * k;
      p.tilt = 0.11 * k;
      p.lean = -7 * k;
      p.smile = 0.6 * k;
      p.brow = 0.5 * k;
      p.jaw = 0.34 * hold(t, 0.4, 1.9, 0.2);
      p.wide = 0.1;
      p.lids = p.joy = hold(t, 0.8, 1.7, 0.16);
      look(0, 0, k);
      break;
    }
    case "candles": {
      // A flame pops up on each horn. He looks from one to the other, then huffs them out.
      const lit = hold(t, 0.3, 3.12, 0.3, 0.1),
        fill = hold(t, 2.05, 3, 0.7, 0.12),
        huff = hold(t, 2.96, 3.45, 0.08, 0.25);
      p.brow = 1 * hold(t, 0.45, 3.1, 0.2) - 0.5 * huff;
      p.pupil = -0.45 * hold(t, 0.45, 1.2, 0.12);
      p.ooh = 0.3 * hold(t, 0.5, 2, 0.15) + 0.5 * huff;
      p.lift = 12 * wave(0.45, 0.4) + 13 * fill - 7 * huff;
      p.puff = 0.95 * fill;
      p.nod = -0.1 * hold(t, 0.6, 3.4, 0.4);
      p.tilt = 0.14 * hold(t, 0.8, 1.45, 0.2) - 0.14 * hold(t, 1.4, 2.05, 0.2);
      p.wind = 1.5 * huff;
      p.earL = p.earR = 0.5 * wave(0.45, 0.4) + 0.5 * huff;
      p.smile = 0.6 * hold(t, 3.3, 4, 0.2);
      look(1.1 * hold(t, 1.4, 2.1, 0.2) - 1.1 * hold(t, 0.8, 1.45, 0.2), -1.15, hold(t, 0.6, 3.2));
      for (const [i, at] of (["hornL", "hornR"] as const).entries()) {
        const d = i ? 1 : -1;
        if (lit > 0)
          prop(
            "flame",
            0,
            0,
            0.16 * lit * (1 + 0.07 * Math.sin(t * 12 + i * 2)),
            1,
            0.12 * Math.sin(t * 3 + i) + d * huff,
            at,
          );
        for (let j = 0; j < 3; j++) {
          const f = (t - 3.1 - j * 0.09) / 0.62;
          if (f > 0 && f < 1)
            prop("smoke", d * 0.05 * f, 0.03 + 0.24 * f, 0.08 + 0.13 * f, Math.sin(Math.PI * f), i + j + f, at);
        }
      }
      break;
    }
    case "hiccup": {
      // Two little hiccups of leftover fire, and a paw over his mouth.
      const hic = [0.45, 1.3].map((at) => wave(at, 0.44)),
        jump = hic[0] + hic[1],
        shy = hold(t, 2, 3.7, 0.35, 0.45);
      p.lift = 25 * jump - 7 * shy;
      p.squash = 0.075 * jump - 0.02 * shy;
      p.ooh = 0.8 * jump;
      p.brow = 1.1 * jump + 0.6 * hold(t, 0.7, 2.6, 0.3);
      p.pupil = -0.6 * jump;
      p.hat = 0.8 * jump;
      p.earL = p.earR = 0.8 * jump - 0.3 * shy;
      p.armL = p.armR = 0.75 * jump;
      p.lips = shy;
      p.worry = 0.5 * shy;
      p.tilt = 0.12 * shy;
      p.joy = p.lids = hold(t, 2.9, 3.75, 0.2);
      look(0.9 * Math.sin((t - 1.8) * 3), 0.1, hold(t, 1.75, 2.9));
      for (const [i, at] of [0.52, 1.37].entries()) {
        const d = i ? 1 : -1,
          f = (t - at) / 0.75,
          g = (t - at - 0.35) / 1.2;
        if (f > 0 && f < 1)
          prop("fireball", d * (0.05 + 0.5 * f), 0.01 + 0.2 * f, 0.1 + 0.26 * f, 1 - f, d * f * 2 + i, "mouth");
        if (g > 0 && g < 1)
          prop("smoke", d * (0.42 + 0.1 * g), 0.18 + 0.3 * g, 0.14 + 0.2 * g, Math.sin(Math.PI * g), i + g, "mouth");
      }
      break;
    }
    case "firefly": {
      // It lands on the end of his nose. He hardly dares to breathe.
      const near = smooth(t, 0.1, 1.45) * (1 - smooth(t, 2.75, 3.9)),
        rest = hold(t, 1.4, 2.75, 0.15, 0.1),
        d = t < 2 ? 1 : -1,
        far = 1 - near;
      const x = far * d * (0.5 + 0.14 * Math.sin(t * 5)) + 0.05 * Math.sin(t * 9) * (1 - rest),
        y = 0.02 + far * (0.5 + 0.12 * Math.sin(t * 6.4)) + 0.04 * Math.cos(t * 8) * (1 - rest);
      prop("firefly", x, y, 0.1, Math.min(1, t * 3, (4 - t) * 3) * (0.8 + 0.2 * Math.sin(t * 7)), 0, "nose");
      p.brow = 0.9 * hold(t, 0.4, 3.3, 0.4);
      p.pupil = 0.4 * near;
      p.ooh = 0.2 * hold(t, 0.9, 2.8, 0.4);
      p.nod = 0.07 * rest;
      p.scrunch = 0.3 * wave(1.9, 0.5);
      p.tilt = 0.06 * Math.sin(t * 2) * near;
      p.earL = 0.5 * hold(t, 1.4, 2.2, 0.2);
      p.earR = 0.5 * hold(t, 1.9, 2.8, 0.2);
      p.smile = 0.5 * hold(t, 2.8, 4, 0.4);
      look(x * 2.4, 0.75 * rest - (y - 0.1) * 2 * (1 - rest), hold(t, 0.05, 3.7));
      break;
    }
    case "bubble": {
      const fill = hold(t, 0.05, 0.72, 0.4, 0.14),
        blow = hold(t, 0.6, 1.85, 0.16, 0.2),
        popped = 3.2;
      p.puff = 0.9 * fill + 0.3 * blow;
      p.ooh = 0.42 * blow;
      p.lift = 9 * fill - 4 * blow;
      p.nod = -0.06 * fill + 0.05 * blow - 0.12 * hold(t, 2, 3.2, 0.5);
      p.brow = 0.5 * hold(t, 0.5, 3.1, 0.4) + 0.7 * wave(popped, 0.5);
      p.pupil = 0.4 * hold(t, 0.7, 3.2, 0.4) - 0.5 * wave(popped, 0.4);
      p.squash = 0.03 * fill - 0.02 * blow;
      p.earL = p.earR = 0.7 * wave(popped, 0.45);
      p.lids = 0.9 * wave(popped, 0.24);
      p.smile = 0.5 * hold(t, 2, 4, 0.5);
      const grown = smooth(t, 0.62, 1.8),
        up = Math.max(0, t - 1.85);
      const x = 0.05 * Math.sin(up * 4) * Math.min(1, up),
        y = 0.01 + 0.15 * grown + 0.32 * up + 0.05 * up * up;
      if (t > 0.62 && t < popped) prop("bubble", x, y, 0.32 * grown * (1 + 0.03 * Math.sin(t * 13)), 1, 0.3, "mouth");
      look(x * 3, 0.55 - y * 2.2, hold(t, 0.6, 3.4));
      for (let i = 0; i < 7; i++) {
        const f = (t - popped) / 0.5,
          a = i * 0.9;
        if (f > 0 && f < 1)
          prop("✧", x + (0.13 + 0.12 * f) * Math.cos(a), y + (0.13 + 0.12 * f) * Math.sin(a), 0.05, 1 - f, a, "mouth");
      }
      break;
    }
    case "juggle": {
      const k = hold(t, 0.15, 3.35, 0.45, 0.5),
        toss = 1.5;
      p.armL = (0.92 + 0.3 * Math.sin((t * 4 * Math.PI) / toss)) * k;
      p.armR = (0.92 - 0.3 * Math.sin((t * 4 * Math.PI) / toss)) * k;
      p.curl = 0.4 * k;
      p.nod = -0.1 * k;
      p.brow = 0.6 * k;
      p.smile = 0.4 * k;
      p.jaw = 0.16 * k;
      p.toesL = 0.5 * k * Math.sin(t * 8);
      p.toesR = -0.5 * k * Math.sin(t * 8);
      p.lean = 6 * Math.sin((t * 2 * Math.PI) / toss) * k;
      p.joy = p.lids = hold(t, 3.2, 3.9, 0.2);
      look(0.8 * Math.sin((t * 2 * Math.PI) / toss), -0.9, k);
      const away = smooth(t, 3.05, 3.75);
      for (let i = 0; i < 3; i++) {
        const f = (t / toss + i / 3) % 1,
          back = f >= 0.5,
          g = (f * 2) % 1,
          x = (back ? 1 : -1) * 0.38 * (1 - 2 * g);
        prop(
          "star",
          x * (1 + away),
          0.44 + 2.75 * g * (1 - g) + 0.4 * away,
          0.13 * smooth(t, 0.1 + i * 0.12, 0.45 + i * 0.12) * (1 - away),
          1,
          t * 4 + i,
        );
      }
      break;
    }
    case "dance":
    case "disco": {
      // Up on his feet, down on one foot or the other on every beat. The disco has a faster tune, and the
      // middle two seconds of that one are four beats that can go round and round.
      const push = wave(0, 0.9),
        end = lasts(name) - 1,
        k = hold(t, 0.55, end + 0.4, 0.42),
        beats = t / (name === "disco" ? 0.5 : theme.beat),
        side = Math.sin(beats * Math.PI),
        swing = Math.sin((beats * Math.PI) / 2);
      p.brace = push;
      p.stand = smooth(t, 0.4, 0.95);
      p.step = side * k;
      p.lean = 21 * side * k;
      p.tilt = -0.11 * side * k;
      p.turn = 0.14 * swing * k;
      p.squash = 0.04 * Math.cos(beats * 2 * Math.PI) * k - 0.06 * push;
      p.lift = 6 * Math.cos(beats * 2 * Math.PI) * k - 20 * push;
      p.armL = (0.72 + 0.75 * side + 0.35 * swing) * k;
      p.armR = (0.72 - 0.75 * side - 0.35 * swing) * k;
      p.curl = 0.3 * k;
      p.smile = 0.45 * k;
      p.jaw = 0.3 * k * (0.6 + 0.4 * side);
      p.joy = p.lids = hold(t, 0.6, end + 0.4, 0.3);
      p.earL = 0.5 * side * k;
      p.earR = -0.5 * side * k;
      sitDown(p, (t - end) * 1.1);
      break;
    }
    case "peekaboo": {
      const hide = hold(t, 0.05, 2.02, 0.5, 0.2),
        boo = hold(t, 1.92, 3.45, 0.12, 0.7);
      p.rub = hide;
      p.cover = hold(t, 0.05, 2.3, 0.5, 0.2);
      p.lids = Math.max(hold(t, 0.25, 1.95, 0.25, 0.1), hold(t, 2.45, 3.4, 0.15));
      p.joy = hold(t, 2.45, 3.4, 0.15);
      p.nod = 0.13 * hide - 0.09 * boo;
      p.lift = -10 * hide + 21 * boo;
      p.squash = -0.025 * hide + 0.045 * boo;
      p.tilt = 0.06 * Math.sin(t * 5) * hold(t, 0.6, 1.9, 0.2);
      p.armL = p.armR = 1.25 * boo;
      p.curl = 0.3 * boo;
      p.jaw = 0.72 * boo;
      p.smile = 0.3 * hide + 0.5 * boo;
      p.brow = 1 * boo;
      p.earL = p.earR = 0.7 * boo - 0.3 * hide;
      p.hat = 0.5 * wave(1.95, 0.3);
      look(0, 0, boo);
      break;
    }
    case "roar": {
      // Head back and let go. The show times its fire to start 0.36 s in.
      const fill = hold(t, 0, 0.44, 0.3, 0.12),
        blow = hold(t, 0.36, 1.85, 0.14, 0.4),
        proud = hold(t, 2.1, 3.9, 0.4, 0.5);
      p.jaw = blow;
      p.wide = 0.05 * blow;
      p.nod = 0.07 * fill - 0.3 * blow;
      p.lift = 12 * fill + 17 * blow;
      p.squash = 0.05 * fill + 0.03 * blow;
      p.puff = 0.8 * fill;
      p.armL = p.armR = 1.15 * blow;
      p.curl = -0.4 * blow;
      p.scrunch = 0.45 * blow;
      p.worry = 0.2 * blow;
      p.wind = 1.9 * blow;
      p.earL = p.earR = -0.7 * blow;
      p.smile = 0.6 * proud;
      p.joy = p.lids = hold(t, 2.3, 3.4, 0.2);
      p.hug = 0.9 * proud;
      break;
    }
    case "startle": {
      const jump = hold(t, 0.02, 0.95, 0.07, 0.5),
        laugh = hold(t, 1.15, 3.2, 0.2, 0.5);
      p.lift = 27 * jump;
      p.squash = 0.06 * jump;
      p.armL = 1 * jump + 0.35 * laugh;
      p.armR = 1 * jump + 1.6 * laugh;
      p.wag = 0.36 * Math.sin(t * 12) * laugh;
      p.ooh = 0.85 * jump;
      p.brow = 1.3 * jump + 0.4 * laugh;
      p.pupil = -0.7 * jump;
      p.hat = 1.3 * wave(0, 0.35);
      p.earL = p.earR = jump;
      p.jaw = laugh * (0.35 + 0.12 * Math.sin(t * 24));
      p.smile = 0.5 * laugh;
      p.joy = p.lids = hold(t, 1.25, 2.3, 0.2);
      p.tilt = 0.05 * Math.sin(t * 17) * jump;
      break;
    }
    case "cheer": {
      const k = hold(t, 0.05, 3.7, 0.3, 0.6),
        beat = Math.sin(t * 15);
      p.armL = (1.75 + 0.22 * beat) * k;
      p.armR = (1.75 - 0.22 * beat) * k;
      p.curl = 0.3 * k;
      p.lift = (10 + 7 * Math.sin(t * 9)) * k;
      p.squash = 0.03 * Math.sin(t * 9) * k;
      p.jaw = (0.5 + 0.1 * beat) * k;
      p.smile = 0.5 * k;
      p.brow = 0.6 * k;
      p.tilt = 0.08 * Math.sin(t * 4.5) * k;
      p.joy = p.lids = Math.max(hold(t, 0.3, 1.6, 0.2), hold(t, 2.3, 3.4, 0.2));
      p.toesL = p.toesR = 0.6 * k * beat;
      look(0, -0.7, k * (1 - p.lids));
      break;
    }
    case "float": {
      const k = hold(t, 0, 4, 0.5),
        slow = Math.sin(t * Math.PI);
      p.armL = (0.85 + 0.35 * slow) * k;
      p.armR = (0.85 - 0.35 * slow) * k;
      p.curl = 0.2 * slow * k;
      p.toesL = 0.7 * slow * k;
      p.toesR = -0.7 * slow * k;
      p.spread = 0.5 * k;
      p.earL = p.earR = 0.45 * k;
      p.hat = 0.45 * k;
      p.brow = 0.8 * k;
      p.pupil = 0.45 * k;
      p.ooh = 0.16 * k;
      p.smile = 0.3 * k;
      p.tilt = 0.09 * slow * k;
      look(0.9 * slow, -0.5, k);
      break;
    }
    case "catch": {
      // One snowflake, straight onto his tongue.
      const f = Math.min(1, t / 1.95),
        open = hold(t, 0.55, 2.05, 0.4, 0.12),
        taste = hold(t, 2.05, 3.3, 0.15, 0.4);
      p.jaw = 0.8 * open;
      p.nod = -0.17 * open + 0.05 * taste;
      p.lift = 13 * open - 5 * taste;
      p.lean = 7 * Math.sin(t * 5) * open;
      p.brow = 0.8 * open;
      p.puff = 0.5 * taste;
      p.joy = p.lids = taste;
      p.scrunch = 0.4 * wave(2.05, 0.6);
      p.squash = -0.02 * wave(2.1, 0.4);
      p.tilt = 0.035 * Math.sin(t * 38) * hold(t, 2.4, 3.2, 0.2, 0.4);
      p.hug = hold(t, 2.3, 3.7, 0.4, 0.5);
      p.smile = 0.5 * taste;
      p.earL = p.earR = 0.5 * open;
      look(0.35 * Math.sin(t * 5), -1.1, open);
      if (f < 1)
        prop("flake", 0.1 * Math.sin(t * 4.2) * (1 - f), 0.95 * (1 - f), 0.12, Math.min(1, t * 3), t * 1.4, "mouth");
      break;
    }
    case "hug": {
      const k = hold(t, 0.05, 3.9, 0.55, 0.6);
      p.hug = k;
      p.joy = p.lids = hold(t, 0.4, 3.5, 0.3);
      p.smile = 0.55 * k;
      p.tilt = 0.1 * Math.sin(t * 2.6) * k;
      p.lean = 11 * Math.sin(t * 2.6) * k;
      p.nod = 0.06 * k;
      p.squash = 0.02 * Math.sin(t * 5.2) * k;
      p.earL = p.earR = 0.3 * k;
      p.toesL = p.toesR = 0.5 * Math.sin(t * 5.2) * k;
      break;
    }
    case "snuff": {
      // Blow out the candles on his horns, at 1.8 s.
      const fill = hold(t, 0.85, 1.8, 0.7, 0.12),
        huff = hold(t, 1.76, 2.3, 0.08, 0.28);
      p.puff = 0.95 * fill;
      p.ooh = 0.55 * huff;
      p.lift = 13 * fill - 7 * huff;
      p.nod = -0.12 * hold(t, 0.2, 2.2, 0.4);
      p.brow = 0.8 * hold(t, 0.1, 1.8);
      p.wind = 1.5 * huff;
      p.earL = p.earR = 0.5 * huff;
      p.smile = 0.6 * hold(t, 2.2, 4, 0.4);
      p.joy = p.lids = hold(t, 2.6, 3.5, 0.2);
      look(0.8 * Math.sin(t * 4), -1.15, hold(t, 0.1, 1.9));
      break;
    }
  }
  return p;
}
