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
// The elbow: how far down the arm, and how far off the line above (the drawn
// arms bow outwards).
export const ELBOW = 0.46,
  BOW = [-26, 13];
// From the elbow, and from the wrist, to the middle of the paw.
export const FOREARM = 108,
  PAW = 30;
// The soft part of the elbow and of the wrist, as shares of the arm.
const SOFT = [0.2, 0.78],
  WRIST = [0.84, 1.04];

// One arm: a shoulder, an elbow and a wrist. Positive turns lift it outwards,
// on either side. `upper` and `fore` are how long each bone looks, which is
// less than 1 when it points at us.
export type Pose = { shoulder: number; elbow: number; wrist: number; upper: number; fore: number };
type Point = [number, number];

const spin = (x: number, y: number, a: number): Point => [
  x * Math.cos(a) - y * Math.sin(a),
  x * Math.sin(a) + y * Math.cos(a),
];

// Up to a point the elbow bends like a soft toy; the rest is a real hinge. The
// sine comes back to nothing when folded right over, so nothing jumps there.
export const softBend = (elbow: number) => 0.6 * Math.sin(elbow);

// How far down the lengthened arm a point of the drawn one is. The paw hardly stretches.
export function along(i: number, s: number, upper: number, fore: number) {
  const length = REST[i][2],
    e = ELBOW * length;
  if (s < e) return s * upper;
  return e * upper + Math.min(s - e, length - e) * fore + Math.max(0, s - length) * (1 + (fore - 1) * 0.3);
}
// Where the soft parts begin and end on the lengthened arm.
export const marks = (i: number, upper: number, fore: number) =>
  [...SOFT, ...WRIST].map((k) => along(i, k * REST[i][2], upper, fore)) as [number, number, number, number];

// A point of the bent arm before the hinge, along and across the resting line.
// The vertex shader in rig.ts does the same.
function soft(i: number, s: number, off: number, curl: number, wrist: number, upper: number, fore: number): Point {
  const [a0, a1, w0, w1] = marks(i, upper, fore);
  let left = along(i, s, upper, fore),
    x = Math.min(left, a0),
    y = 0,
    a = 0;
  left -= x;
  for (const [length, turn] of [
    [a1 - a0, curl],
    [w0 - a1, 0],
    [w1 - w0, wrist],
    [Infinity, 0],
  ]) {
    const t = Math.min(left, length),
      b = a + (turn / length) * t;
    if (Math.abs(b - a) < 1e-4) {
      x += t * Math.cos(a);
      y += t * Math.sin(a);
    } else {
      x += (t * (Math.sin(b) - Math.sin(a))) / (b - a);
      y += (t * (Math.cos(a) - Math.cos(b))) / (b - a);
    }
    a = b;
    left -= t;
  }
  return [x - off * Math.sin(a), y + off * Math.cos(a)];
}

// Where the elbow is on the bent arm, along and across the resting line.
export function joint(i: number, pose: Pose): Point {
  const d = i * 2 - 1;
  return soft(i, ELBOW * REST[i][2], BOW[i], d * softBend(pose.elbow), d * pose.wrist, pose.upper, pose.fore);
}

// Where the elbow and the middle of the paw end up, from the shoulder (y up).
export function limb(i: number, pose: Pose): { elbow: Point; paw: Point } {
  const d = i * 2 - 1,
    curl = softBend(pose.elbow),
    [ax, ay, length] = REST[i];
  const e = joint(i, pose),
    p = soft(i, length + PAW, 0, d * curl, d * pose.wrist, pose.upper, pose.fore);
  const [hx, hy] = spin(p[0] - e[0], p[1] - e[1], d * (pose.elbow - curl));
  const place = ([s, off]: Point): Point => spin(ax * s - ay * off, ay * s + ax * off, d * pose.shoulder);
  return { elbow: place(e), paw: place([e[0] + hx, e[1] + hy]) };
}

// The nearest turn to `near` that points the same way as `angle`.
export const nearest = (angle: number, near: number) =>
  angle - 2 * Math.PI * Math.round((angle - near) / (2 * Math.PI));

// Bend the arm so the middle of the paw lands on a point, given from the
// shoulder. `lift` is where the upper arm would like to be; it only gives way
// when the forearm can't stretch that far. `bend` is roughly how far the elbow
// turns: folded in front of him unless told otherwise.
export function reachFor(
  i: number,
  x: number,
  y: number,
  lift: number,
  { bend = 0.5 - Math.PI, upper = 1, most = 1.4 } = {},
): Pose {
  const d = i * 2 - 1,
    // Mirrored, so that both arms are the one on his left, on the right of the page.
    px = x * d,
    reach = Math.hypot(px, y);
  const start = limb(i, { shoulder: 0, elbow: 0, wrist: 0, upper, fore: 1 });
  const [ex, ey] = start.elbow,
    bone = Math.hypot(ex, ey),
    hang = Math.atan2(ey, ex * d),
    fold = Math.atan2(start.paw[1] - ey, (start.paw[0] - ex) * d) - hang;
  let elbow = hang + lift,
    fore = Math.hypot(px - bone * Math.cos(elbow), y - bone * Math.sin(elbow)) / FOREARM;
  if (fore > most || fore < 0.8) {
    fore = Math.min(most, Math.max(0.8, fore));
    const arm = fore * FOREARM,
      cos = (bone ** 2 + reach ** 2 - arm ** 2) / Math.max(1, 2 * bone * reach),
      open = Math.acos(Math.min(1, Math.max(-1, cos))),
      to = Math.atan2(y, px);
    // Of the two ways to get there, the one that moves the upper arm least.
    const [a, b] = [nearest(to + open, elbow), nearest(to - open, elbow)];
    elbow = Math.abs(a - elbow) < Math.abs(b - elbow) ? a : b;
  }
  const aim = Math.atan2(y - bone * Math.sin(elbow), px - bone * Math.cos(elbow));
  const pose = { shoulder: elbow - hang, elbow: nearest(aim - elbow - fold, bend), wrist: 0, upper, fore };
  // The soft elbow gives a little, so nudge both joints until the paw is there.
  for (let n = 0; n < 5; n++) {
    const at = limb(i, pose).paw,
      dx = x - at[0],
      dy = y - at[1];
    if (Math.hypot(dx, dy) < 0.5) break;
    const h = 1e-3,
      s = limb(i, { ...pose, shoulder: pose.shoulder + h }).paw,
      e = limb(i, { ...pose, elbow: pose.elbow + h }).paw;
    const a = (s[0] - at[0]) / h,
      b = (e[0] - at[0]) / h,
      c = (s[1] - at[1]) / h,
      f = (e[1] - at[1]) / h;
    // Damped, so an arm at full stretch points at it instead of flailing.
    const m = 60,
      p = a * a + c * c + m,
      q = a * b + c * f,
      r = b * b + f * f + m,
      det = p * r - q * q,
      gx = a * dx + c * dy,
      gy = b * dx + f * dy;
    pose.shoulder += Math.min(0.3, Math.max(-0.3, (r * gx - q * gy) / det));
    pose.elbow += Math.min(0.3, Math.max(-0.3, (p * gy - q * gx) / det));
  }
  return pose;
}
