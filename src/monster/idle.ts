import { pulse, shuffleBag } from "./surprises";
import { hold, smooth } from "./motion";
export const gestures = [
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
] as const;
export type Gesture = (typeof gestures)[number] | "tip" | "stretch" | "curious" | "wave";
export type Prop = { symbol: string; x: number; y: number; size: number; opacity: number; rotation: number };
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
const rest = () => ({
  stand: 0,
  brace: 0,
  rub: 0,
  lips: 0,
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
export function gesture(name: Gesture | null, t: number) {
  const p = rest();
  if (t < 0 || t > 4) return p;
  const wave = (start: number, duration: number) => pulse(t - start, duration);
  const prop = (symbol: string, x: number, y: number, size: number, opacity = 1, rotation = 0) =>
    p.props.push({ symbol, x, y, size, opacity, rotation });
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
        settle = wave(3.04, 0.96),
        dance = hold(t, 1.25, 2.75, 0.3);
      p.brace = push + settle;
      p.stand = smooth(t, 0.46, 1.06) * (1 - smooth(t, 3.24, 3.86));
      p.squash = -0.07 * push + 0.07 * wave(0.62, 0.6) - 0.05 * settle - 0.08 * wave(3.66, 0.34);
      p.lean = 12 * Math.sin((t - 1.2) * 7) * dance;
      p.tilt = -0.05 * Math.sin((t - 1.2) * 7) * dance;
      p.nod = 0.2 * push + 0.15 * settle - 0.07 * p.stand;
      p.lift = -34 * push - 24 * settle;
      p.armL = p.armR = 0.24 * dance + 0.5 * wave(0.86, 0.7);
      p.brow = 0.6 * p.stand;
      p.smile = 0.35 * p.stand;
      p.joy = hold(t, 1.75, 2.65);
      p.lids = p.joy;
      p.jaw = 0.32 * hold(t, 1.75, 2.55);
      p.wide = 0.2;
      p.belly = 0.5 * wave(3.66, 0.34);
      look(0, 0.8, Math.min(1, p.brace));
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
        beat = Math.sin(t * 6.6);
      p.tilt = 0.14 * beat * k;
      p.lean = -13 * beat * k;
      p.lift = 5 * Math.abs(beat) * k;
      p.squash = 0.018 * Math.cos(t * 13.2) * k;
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
      p.armR = (1.86 + 0.27 * Math.sin((t - 0.4) * 13) * hold(t, 0.4, 2.1, 0.2)) * k;
      p.curl = 0.3 * k;
      p.tilt = 0.11 * k;
      p.lean = -7 * k;
      p.smile = 0.6 * k;
      p.brow = 0.5 * k;
      p.jaw = 0.34 * hold(t, 0.4, 1.9, 0.2);
      p.wide = 0.1;
      p.lids = p.joy = hold(t, 0.8, 1.7, 0.16);
      look(0, 0, k);
    }
  }
  return p;
}
