// Exhaust every choice before reshuffling. Avoid a repeat across the seam.
export function shuffleBag<T>(items: readonly T[]): () => T {
  let remaining: T[] = [],
    previous: T | undefined;
  return () => {
    if (!remaining.length) remaining = [...items];
    let i = Math.floor(Math.random() * remaining.length);
    if (remaining[i] === previous && remaining.length > 1) i = (i + 1) % remaining.length;
    return (previous = remaining.splice(i, 1)[0]);
  };
}
export const tickles = ["squeak", "sway", "hiccups", "flap", "shy"] as const;
export type Tickle = (typeof tickles)[number];
export const meals = ["bank", "zigzag", "lob", "bounce", "swoop"] as const;
export type Meal = (typeof meals)[number];
export const bursts = ["fountain", "heart", "spiral", "halo", "bubbles", "confetti", "fire"] as const;
export type Burst = (typeof bursts)[number];
const clamp = (x: number) => Math.min(1, Math.max(0, x));
export const pulse = (t: number, d: number) => (t < 0 || t > d ? 0 : Math.sin((Math.PI * t) / d) ** 2);

// His hat or bag is knocked askew, he notices, then a paw puts it back.
// knock: how far out of place, reach: the paw, shock: his face.
const smooth = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x));
export const fumbleTime = 2.6;
export function fumble(age: number) {
  if (age < 0 || age >= fumbleTime) return { knock: 0, reach: 0, shock: 0 };
  const wobble = 1 + 0.45 * Math.sin(age * 19) * Math.exp(-4.5 * age);
  return {
    knock: smooth(age / 0.14) * wobble * (1 - smooth((age - 1.4) / 0.32)) - 0.14 * pulse(age - 1.62, 0.4),
    reach: smooth((age - 0.6) / 0.55) * (1 - smooth((age - 2.05) / 0.5)),
    shock: pulse(age, 1),
  };
}

// A spicy worry comes back out as fire. inhale: he fills up, flame: how hard it blows, after: the
// smoky moment that follows, all from the time the burp starts.
export const burpTime = (burst: Burst) => (burst === "fire" ? 2.6 : 1.3);
export function breath(age: number) {
  return {
    inhale: smooth(age / 0.32) * (1 - smooth((age - 0.36) / 0.12)),
    flame: smooth((age - 0.36) / 0.16) * (1 - smooth((age - 1.35) / 0.32)),
    after: smooth((age - 1.62) / 0.2),
  };
}

// How far a worry is on its way to his mouth, from the time since feeding: up fast, a moment hanging in
// the air, then down in a hurry.
export const throwTime = { start: 0.72, end: 1.4 };
export function toss(u: number) {
  const x = clamp((u - throwTime.start) / (throwTime.end - throwTime.start)) - 0.5;
  return 0.5 + 0.12 * x + 3.52 * x ** 3;
}

// Everything holds its breath just before the gulp: the music stops and the lamps sink, from 0 to 1.
export const gulpTime = 1.3;
export const hush = { start: gulpTime - 0.3, down: gulpTime - 0.2, end: gulpTime - 0.02 };
export const hushed = (u: number) => smooth((u - hush.start) / 0.14) * (1 - smooth((u - hush.end) / 0.3));

// As the total goes up, one ring of light goes out from the jar. reach: how far it has come, 1 being right
// across the screen, bright: from 0 to 1, by the seconds since the worry landed.
export const rippleTime = 1.7;
export function ripple(age: number) {
  const f = clamp(age / rippleTime);
  return { reach: 1.15 * (1 - (1 - f) ** 1.6), bright: age < 0 ? 0 : smooth(age / 0.2) * (1 - f) ** 1.1 };
}

// The scrap that is left of a worry flies from his mouth over the rim of the jar and drops in. p: 0 to 1,
// the points are in screen pixels.
export type Spot = { x: number; y: number };
export const scrapTime = 0.85;
export function toJar(p: number, from: Spot, to: Spot): Spot {
  const k = clamp(p),
    f = (k + smooth(k)) / 2,
    over = { x: to.x + 0.25 * (from.x - to.x), y: Math.min(from.y, to.y) - 110 };
  const along = (axis: "x" | "y") => (1 - f) ** 2 * from[axis] + 2 * f * (1 - f) * over[axis] + f * f * to[axis];
  return { x: along("x"), y: along("y") };
}

// Horizontal and vertical offsets in body lengths. The eyes and paws follow
// the same trajectory as the note, including the final turn into the mouth.
export function flight(style: Meal, f: number, side: number): [number, number] {
  const arc = Math.sin(Math.PI * f),
    turn = arc * clamp((0.94 - f) / 0.29);
  switch (style) {
    case "zigzag":
      return [side * 0.33 * turn * Math.cos(1.45 * Math.PI * f), 0.17 * turn];
    case "lob":
      return [-side * 0.27 * turn, 0.45 * turn];
    case "bounce":
      return [side * 0.38 * turn, 0.23 * Math.abs(Math.sin(2 * Math.PI * f)) * turn];
    case "swoop":
      return [-side * 0.39 * turn * turn, 0.3 * turn * turn];
    default:
      return [side * 0.37 * turn, 0.26 * turn];
  }
}
export function chewPhase(style: Meal, u: number) {
  const p = clamp((u - 1.4) / 1.8);
  const speed = { bank: 0, zigzag: 0.55, lob: -0.5, bounce: 0.34, swoop: -0.3 }[style];
  return 5 * (p + speed * p * (1 - p));
}

// A visitor flies in from the satchel, pauses by the hat and spirals away.
export type Guest = { x: number; y: number; scale: number };
export function visitor(age: number): Guest | null {
  if (age < 0 || age >= 4) return null;
  const t = clamp(age / 1.8),
    exit = clamp((age - 2.8) / 1.2);
  const x = -0.27 + 0.36 * t - 0.34 * Math.sin(Math.PI * t) + 0.58 * exit + 0.04 * Math.sin(age * 7);
  const y = 0.29 + 0.77 * t + 0.07 * Math.sin(age * 5) + 0.28 * exit;
  return { x, y, scale: Math.min(1, age * 5, (4 - age) * 3) };
}
