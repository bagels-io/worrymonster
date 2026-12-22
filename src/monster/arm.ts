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
// The elbow: how far down the arm, how far off the line above (the drawn arms
// bow outwards), and from there to the fingers.
export const ELBOW = 0.46,
  BOW = [-26, 13],
  FOREARM = 108;
// Where the elbow is from the shoulder (y up), once the arm has turned and stretched.
export function elbowAt(i: number, turned = 0, long = 1, wide = 1): [number, number] {
  const [ax, ay, length] = REST[i],
    s = length * ELBOW * long,
    off = BOW[i] * wide,
    x = ax * s - ay * off,
    y = ay * s + ax * off;
  return [x * Math.cos(turned) - y * Math.sin(turned), x * Math.sin(turned) + y * Math.cos(turned)];
}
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

// Folding at the elbow: the turn and stretch of the forearm that put the paw on
// a point given from the elbow. It always folds in front of him, never outwards.
export function foldTo(i: number, x: number, y: number): [number, number] {
  const d = i * 2 - 1,
    [ax, ay] = REST[i];
  let turn = d * (Math.atan2(y, x) - Math.atan2(ay, ax));
  while (turn > 0.8) turn -= 2 * Math.PI;
  while (turn <= 0.8 - 2 * Math.PI) turn += 2 * Math.PI;
  return [turn, Math.min(1.7, Math.max(0.8, Math.hypot(x, y) / FOREARM))];
}
