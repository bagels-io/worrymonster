import { clamp, smooth } from "./motion";

// The note as a real sheet of paper: points joined so that it can bend but not stretch, with weight, and
// air that pushes back on its flat side and hardly at all on its edge. It is picked up by its top edge, then
// squeezed from all round until it is a ball. Lengths are pixels, y is up, z is towards us, and the middle of
// the sheet starts at 0, 0, 0.
const GRAVITY = 1500;
/** Short, even steps, so a slow screen sees the same sheet as a fast one. */
const STEP = 1 / 240;
const PASSES = 4;
/** Seconds since he was fed: when it is snatched up, and when it is squeezed. */
export const lifting = (u: number) => smooth(u / 0.34);
export const squeezing = (u: number) => smooth((u - 0.3) / 0.5);
/** Where the hand that has it is, above where the note lay. */
export const handAt = (u: number) => lifting(u) * 46 - 18 * squeezing(u);
/** By now it is a ball that keeps its shape. */
const DONE = 1;

export type Sheet = ReturnType<typeof makeSheet>;
export function makeSheet(width: number, height: number, ball: number, random = Math.random) {
  const cols = 45,
    rows = Math.round(clamp((cols * height) / width, 14, 30)),
    count = cols * rows,
    dx = width / (cols - 1),
    dy = height / (rows - 1);
  const at = new Float32Array(count * 3),
    was = new Float32Array(count * 3),
    speed = new Float32Array(count * 3),
    normal = new Float32Array(count * 3),
    uv = new Float32Array(count * 2),
    /** Everything as it is drawn: around the hand, and what the place before was. */
    drawn = new Float32Array(count * 3),
    before = new Float32Array(count * 3),
    shade = new Float32Array(count).fill(1);
  const id = (x: number, y: number) => y * cols + x;

  // Nobody's note is quite flat: a few faint folds decide where it gives way first.
  const folds = Array.from({ length: 7 }, () => {
    const a = random() * Math.PI;
    return { x: Math.cos(a), y: Math.sin(a), d: (random() - 0.5) * width * 0.8, up: random() - 0.5 };
  });
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const i = id(x, y),
        px = x * dx - width / 2,
        py = height / 2 - y * dy;
      at.set([px, py, 0], i * 3);
      uv.set([x / (cols - 1), 1 - y / (rows - 1)], i * 2);
    }
  drawn.set(at);
  before.set(at);

  // Two points and how far apart they lie. Next to each other they hold the sheet together; two apart they
  // stop it folding.
  const pairs: number[] = [],
    lengths: number[] = [];
  const join = (x: number, y: number, h: number, v: number) => {
    if (x + h < 0 || x + h >= cols || y + v >= rows) return;
    pairs.push(id(x, y), id(x + h, y + v));
    lengths.push(Math.hypot(h * dx, v * dy));
  };
  const all = (links: [number, number][]) => {
    for (const [h, v] of links) for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) join(x, y, h, v);
  };
  // prettier-ignore
  all([[1, 0], [0, 1], [1, 1], [-1, 1]]);
  const flat = pairs.length / 2;
  // prettier-ignore
  all([[2, 0], [0, 2]]);
  const a = Uint16Array.from(pairs.filter((_, i) => i % 2 === 0)),
    b = Uint16Array.from(pairs.filter((_, i) => i % 2 === 1)),
    length = Float32Array.from(lengths);

  // What squeezes it: flat sides at every angle, closing in, which leave it faceted as a palm and fingers do.
  const sides = Array.from({ length: 30 }, (_, i) => {
    const z = 1 - (2 * i + 1) / 30,
      turn = i * 2.39996 + random() * 0.5,
      r = Math.sqrt(1 - z * z);
    return { x: r * Math.cos(turn), y: r * Math.sin(turn), z, d: 0.84 + random() * 0.16 };
  });
  const widest = Math.hypot(width, height) / 2 + 8;
  // Held by a pinch on either side of the middle of its top edge.
  const pinches = [0.3, 0.7].map((x) => id(Math.round(x * (cols - 1)), 1));
  /** How readily each point gives way: not at all between finger and thumb. */
  const gives = new Float32Array(count).fill(1);
  let clock = 0;

  function normals() {
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) {
        const l = id(Math.max(0, x - 1), y) * 3,
          r = id(Math.min(cols - 1, x + 1), y) * 3,
          u = id(x, Math.max(0, y - 1)) * 3,
          d = id(x, Math.min(rows - 1, y + 1)) * 3;
        const hx = at[r] - at[l],
          hy = at[r + 1] - at[l + 1],
          hz = at[r + 2] - at[l + 2],
          vx = at[u] - at[d],
          vy = at[u + 1] - at[d + 1],
          vz = at[u + 2] - at[d + 2];
        const nx = hy * vz - hz * vy,
          ny = hz * vx - hx * vz,
          nz = hx * vy - hy * vx,
          k = 1 / (Math.hypot(nx, ny, nz) || 1),
          i = id(x, y) * 3;
        normal[i] = nx * k;
        normal[i + 1] = ny * k;
        normal[i + 2] = nz * k;
      }
  }

  function step() {
    clock += STEP;
    const u = clock,
      hand = handAt(u),
      squeeze = squeezing(u),
      held = u < 0.42,
      // Let go of, crumpled paper opens a little.
      radius = widest + (ball / 2 - widest) * squeeze + ball * 0.05 * smooth(u, 0.8, 0.95),
      stiff = 0.5 * (1 - squeeze) ** 2;
    normals();
    was.set(at);
    for (let i = 0; i < count; i++) {
      const j = i * 3;
      let vx = speed[j],
        vy = speed[j + 1] - GRAVITY * STEP * (1 - squeeze),
        vz = speed[j + 2];
      // The air: the harder its flat side is pushed through it, the harder it pushes back.
      const nx = normal[j],
        ny = normal[j + 1],
        nz = normal[j + 2],
        gust = 60 * Math.sin(at[j] * 0.021 + u * 13) * Math.sin(at[j + 1] * 0.03 + u * 9) * lifting(u),
        through = vx * nx + vy * ny + vz * nz - gust,
        push = through * (1 - Math.exp(-(2 + 0.05 * Math.abs(through)) * STEP));
      const keep = Math.exp(-(0.6 + 14 * squeeze) * STEP);
      vx = (vx - nx * push) * keep;
      vy = (vy - ny * push) * keep;
      vz = (vz - nz * push) * keep;
      at[j] += vx * STEP;
      at[j + 1] += vy * STEP;
      at[j + 2] += vz * STEP;
    }
    if (squeeze > 0 && squeeze < 0.5)
      // The faint folds give.
      for (let i = 0; i < count; i++) {
        const j = i * 3;
        for (const { x, y, d, up } of folds) {
          const off = Math.abs((uv[i * 2] - 0.5) * width * x + (uv[i * 2 + 1] - 0.5) * height * y - d);
          at[j + 2] += up * 1.6 * Math.max(0, 1 - off / 34);
        }
      }
    for (const i of pinches) gives[i] = held ? 0 : 1;
    if (held)
      pinches.forEach((i, n) => {
        const side = n ? 1 : -1,
          up = lifting(u);
        at[i * 3] = (uv[i * 2] - 0.5) * width * (1 - 0.1 * up);
        at[i * 3 + 1] = height / 2 - dy + hand + side * 7 * up;
        at[i * 3 + 2] = 26 * up;
      });
    for (let pass = 0; pass < PASSES; pass++) {
      for (let c = 0; c < a.length; c++) {
        const p = a[c] * 3,
          q = b[c] * 3;
        const x = at[q] - at[p],
          y = at[q + 1] - at[p + 1],
          z = at[q + 2] - at[p + 2],
          l = Math.sqrt(x * x + y * y + z * z) || 1e-6;
        const gp = gives[a[c]],
          gq = gives[b[c]],
          k = ((c < flat ? 1 : stiff) * (l - length[c])) / (l * (gp + gq || 1));
        at[p] += x * k * gp;
        at[p + 1] += y * k * gp;
        at[p + 2] += z * k * gp;
        at[q] -= x * k * gq;
        at[q + 1] -= y * k * gq;
        at[q + 2] -= z * k * gq;
      }
      for (let i = 0; i < count; i++) {
        const j = i * 3;
        // Behind it is the page, and then his tummy.
        if (at[j + 2] < -14 && squeeze < 0.5) at[j + 2] = -14;
        if (squeeze <= 0) continue;
        // Nowhere near any side.
        if (at[j] ** 2 + (at[j + 1] - hand) ** 2 + at[j + 2] ** 2 < (0.84 * radius) ** 2) continue;
        for (const { x, y, z, d } of sides) {
          const over = at[j] * x + (at[j + 1] - hand) * y + at[j + 2] * z - d * radius;
          if (over <= 0) continue;
          at[j] -= x * over;
          at[j + 1] -= y * over;
          at[j + 2] -= z * over;
        }
      }
    }
    for (let j = 0; j < at.length; j++) speed[j] = clamp((at[j] - was[j]) / STEP, -2500, 2500);
  }

  return {
    cols,
    rows,
    uv,
    drawn,
    before,
    shade,
    /** Moves it on to this many seconds after he was fed. */
    to(u: number) {
      before.set(drawn);
      while (clock + STEP <= Math.min(u, DONE)) step();
      const hand = handAt(clock),
        gathered = squeezing(clock);
      for (let i = 0; i < count; i++) {
        const j = i * 3;
        drawn[j] = at[j];
        drawn[j + 1] = at[j + 1] - hand;
        drawn[j + 2] = at[j + 2];
        // Little light gets in between the layers.
        const deep = 1 - Math.hypot(drawn[j], drawn[j + 1], drawn[j + 2]) / (ball * 0.5);
        shade[i] = 1 - gathered * clamp(deep * 1.5, 0, 0.6);
      }
    },
  };
}
