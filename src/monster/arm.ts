// The arms as the artwork drew them: where they hang from, which way they
// point at rest (y up) and how far it is to the wrist.
export const SHOULDER = [
  [335, 588],
  [689, 588],
];
export const REST = [
  [-0.55, -0.835, 142],
  [0.56, -0.83, 146],
];
// The upper arm stays straight and the rest bends along an arc.
export const BEND = 0.16;
// Furthest each paw may stretch or tuck in to touch something.
const SHORT = 0.78,
  LONG = 1.75;

// Where the wrist ends up, from the shoulder, once an arm is turned and bent.
// `past` carries on along the hand, in art pixels, to reach its middle.
export function wrist(i: number, roll: number, curl: number, far = 1, past = 0): [number, number] {
  const [ax, ay, length] = REST[i],
    arc = 1 - BEND;
  const k = (Math.abs(curl) < 0.002 ? 0.002 : curl) / arc,
    bent = k * arc;
  const s = BEND + Math.sin(bent) / k + (past / length) * Math.cos(bent),
    d = (1 - Math.cos(bent)) / k + (past / length) * Math.sin(bent);
  const x = s * ax - d * ay,
    y = s * ay + d * ax;
  const c = Math.cos(roll),
    n = Math.sin(roll);
  return [(x * c - y * n) * length * far, (x * n + y * c) * length * far];
}

// The turn and stretch that put the middle of a bent paw on a point, given
// from the shoulder. Turns run from across the lap (negative) to overhead.
export function reachFor(i: number, curl: number, x: number, y: number, past = 30): [number, number] {
  const d = i * 2 - 1,
    [px, py] = wrist(i, 0, curl, 1, past);
  let turn = d * (Math.atan2(y, x) - Math.atan2(py, px));
  while (turn > 3.9) turn -= 2 * Math.PI;
  while (turn <= 3.9 - 2 * Math.PI) turn += 2 * Math.PI;
  const far = Math.hypot(x, y) / Math.hypot(px, py);
  return [turn, Math.min(LONG, Math.max(SHORT, far))];
}
