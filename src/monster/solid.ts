import * as T from "three";

// He is drawn from the front, as layers (see rig.ts). For a twirl he needs sides and a back too, so
// these are the same parts as closed, rounded shapes: rings stacked along each part and joined up.
// Points are in art pixels like everything else, with y pointing down the page and z towards us.
type Point = [number, number, number];
/** Middle, half width and half depth of one level ring. */
type Ring = [y: number, x: number, rx: number, z: number, rz: number];
type Shape = {
  point: number[];
  /** Where in the artwork each point takes its colour from. */
  skin: number[];
  /** 1 where there is only fur behind; 0 where the back looks like the front, as with paws and horns. */
  woolly: number[];
  index: number[];
};
const AROUND = 48;
const empty = (): Shape => ({ point: [], skin: [], woolly: [], index: [] });

/** Join rings of points up into a closed skin. */
function loft(
  shape: Shape,
  rings: number,
  around: number,
  at: (ring: number, angle: number) => Point,
  woolly: number,
  skin: (ring: number, angle: number, p: Point) => [number, number] = (_, __, p) => [p[0], p[1]],
) {
  const first = shape.point.length / 3;
  for (let j = 0; j < rings; j++)
    for (let i = 0; i < around; i++) {
      const angle = (i / around) * Math.PI * 2,
        p = at(j, angle);
      shape.point.push(...p);
      shape.skin.push(...skin(j, angle, p));
      shape.woolly.push(woolly);
      if (!j) continue;
      const a = first + j * around + i,
        b = first + j * around + ((i + 1) % around);
      shape.index.push(a - around, b - around, b, a - around, b, a);
    }
  return shape;
}

/** Smooth steps between a few measured rings, rounding off both ends. */
function levels(rings: Ring[], step = 7): Ring[] {
  const out: Ring[] = [];
  for (let k = 0; k < rings.length - 1; k++) {
    const [p0, p1, p2, p3] = [k - 1, k, k + 1, k + 2].map((i) => rings[Math.min(rings.length - 1, Math.max(0, i))]);
    const n = Math.max(1, Math.round(Math.abs(p2[0] - p1[0]) / step));
    for (let i = 0; i < n; i++) {
      const t = i / n;
      out.push(
        p1.map(
          (_, c) =>
            0.5 *
            (2 * p1[c] +
              (p2[c] - p0[c]) * t +
              (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t * t +
              (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t ** 3),
        ) as Ring,
      );
    }
  }
  return [...out, rings[rings.length - 1]];
}
function stack(shape: Shape, rings: Ring[], woolly: number, around = AROUND, swell?: (x: number, y: number) => number) {
  const all = levels(rings);
  return loft(
    shape,
    all.length,
    around,
    (j, a) => {
      const [y, x, rx, z, rz] = all[j],
        px = x + Math.max(0.5, rx) * Math.cos(a),
        s = Math.sin(a);
      return [px, y, z + Math.max(0.5, rz) * s + (swell && s > 0 ? swell(px, y) * s : 0)];
    },
    woolly,
  );
}
const ball = (x: number, y: number, z: number, rx: number, ry: number, rz: number): Ring[] =>
  [0, 0.12, 0.3, 0.5, 0.7, 0.88, 1].map((k) => {
    const w = Math.sin(k * Math.PI);
    return [y - ry * Math.cos(k * Math.PI), x, rx * w, z, rz * w];
  });

function head() {
  const shape = empty();
  // [y, half width]: the skull without its ears and horns.
  const skull = [
    [266, 2],
    [270, 34],
    [280, 74],
    [292, 104],
    [306, 130],
    [324, 156],
    [350, 179],
    [390, 195],
    [430, 201],
    [470, 204],
    [500, 202],
    [530, 193],
    [555, 177],
    [575, 152],
    [591, 114],
    [601, 66],
    [605, 2],
  ];
  // His snout comes forward a little.
  const snout = (x: number, y: number) => 24 * Math.exp(-(((x - 514) / 96) ** 2) - ((y - 506) / 50) ** 2);
  stack(
    shape,
    skull.map(([y, w]) => [y, 514, w, 0, w * 0.8]),
    1,
    64,
    snout,
  );
  stack(shape, ball(284, 428, -4, 50, 51, 21), 1, 24);
  stack(shape, ball(748, 430, -4, 54, 51, 21), 1, 24);
  const horn = (rings: number[][]) =>
    stack(
      shape,
      rings.map(([y, x, r]) => [y, x, r, 0, r * 0.94]),
      0,
      20,
    );
  horn([
    [249, 347, 1],
    [252, 347, 8],
    [260, 346, 14],
    [270, 346, 18],
    [284, 346, 22],
    [300, 349, 27],
    [318, 354, 30],
    [336, 362, 32],
    [366, 384, 32],
  ]);
  horn([
    [259, 711, 1],
    [262, 711, 7],
    [271, 711, 13],
    [284, 710, 18],
    [300, 708, 22],
    [318, 704, 26],
    [336, 697, 29],
    [370, 674, 30],
  ]);
  return shape;
}
function body() {
  const shape = empty();
  const torso = [
    [490, 2],
    [494, 62],
    [504, 104],
    [518, 134],
    [534, 154],
    [552, 171],
    [572, 183],
    [600, 196],
    [640, 206],
    [680, 217],
    [720, 223],
    [760, 224],
    [800, 217],
    [832, 200],
    [856, 172],
    [873, 126],
    [884, 66],
    [888, 2],
  ];
  stack(
    shape,
    torso.map(([y, w]) => [y, 513, w, 0, w * 0.6]),
    1,
    64,
  );
  // The tail nobody has seen until now.
  return stack(shape, ball(513, 794, -146, 46, 44, 42), 1, 28);
}
/** Half his arms. */
function limb(i: number) {
  const left = [
    [546, 312, 2],
    [550, 311, 16],
    [560, 309, 32],
    [580, 304, 46],
    [600, 293, 56],
    [620, 285, 58],
    [644, 272, 57],
    [662, 259, 49],
    [680, 254, 40],
    [698, 256, 36],
    [712, 255, 32],
    [724, 249, 22],
    [731, 246, 2],
  ];
  const right = [
    [546, 706, 2],
    [550, 707, 16],
    [562, 711, 30],
    [580, 714, 42],
    [600, 720, 52],
    [620, 728, 56],
    [644, 738, 57],
    [662, 747, 57],
    [680, 753, 54],
    [698, 757, 47],
    [712, 762, 38],
    [728, 769, 22],
    [737, 772, 2],
  ];
  return stack(
    empty(),
    (i ? right : left).map(([y, x, r]) => [y, x, r, 34, r * 0.8]),
    0,
    28,
  );
}
/** How far his heel is behind the middle of his leg, and how high his hip is when he stands. */
export const LEG = { heel: 58, hip: 154 };
/** A leg to stand on, around [512, 891]: short and stout, with a flat sole and three toes in front. */
function leg(i: number) {
  const d = i * 2 - 1,
    shape = empty();
  // [height, half width, middle and half depth]
  const rings = [
    [160, 2, 0, 2],
    [156, 34, 0, 34],
    [146, 56, 0, 54],
    [120, 65, 0, 62],
    [84, 65, 0, 62],
    [54, 66, 2, 63],
    [32, 70, 6, 66],
    [14, 70, 8, 67],
    [5, 65, 7, 63],
    [0, 56, 6, 54],
  ];
  stack(
    shape,
    rings.map(([up, rx, z, rz]) => [891 - up, 512, rx, z, rz]),
    1,
    40,
  );
  // Bare soles and toes are painted on his seated feet (legL and legR in rig.json).
  const pad = i ? [661, 845] : [374, 845];
  loft(
    shape,
    5,
    40,
    (j, a) => {
      const r = [58, 54, 40, 20, 0.5][j];
      return [512 + r * 0.92 * Math.cos(a), 891 + [-3, 0, 0.6, 0.8, 0.8][j], 8 + r * Math.sin(a)];
    },
    0,
    (_, __, [x, , z]) => [pad[0] + (x - 512) * 0.66, pad[1] - (z - 8) * 0.62],
  );
  const toe = i ? [675, 804] : [386, 804];
  for (const [across, z, r] of [
    [-30, 66, 19],
    [6, 70, 21],
    [40, 60, 19],
  ]) {
    const x = 512 + d * across;
    loft(
      shape,
      9,
      18,
      (j, a) => {
        const k = (j / 8) * Math.PI,
          w = Math.max(0.02, Math.sin(k));
        return [x + r * w * Math.cos(a), 891 - r * 0.86 * (1 + Math.cos(k)), z + r * 1.1 * w * Math.sin(a)];
      },
      0,
      (_, __, p) => [toe[0] + ((p[0] - x) / r) * 11, toe[1] + ((p[1] - 891 + r * 0.86) / r) * 11],
    );
  }
  return shape;
}
function hat() {
  // From the button on top, over the crown, round the brim and up inside.
  const line = [
    [0.5, 87],
    [7, 87],
    [11, 84],
    [13, 79],
    [27, 76],
    [42, 68],
    [53, 55],
    [59, 38],
    [61, 20],
    [63, 13],
    [76, 6],
    [89, -3],
    [98, -11],
    [98, -15],
    [88, -10],
    [70, -2],
    [58, 4],
    [2, 8],
  ];
  // It sits a touch to one side and forward, as he likes it.
  const roll = 0.255,
    nod = 0.13,
    [cx, cy, cz] = [573, 291, 12];
  const tilted = (x: number, y: number, z: number): Point => {
    const up = y * Math.cos(nod) - z * Math.sin(nod),
      out = y * Math.sin(nod) + z * Math.cos(nod);
    return [cx + x * Math.cos(roll) + up * Math.sin(roll), cy + x * Math.sin(roll) - up * Math.cos(roll), cz + out];
  };
  return loft(
    empty(),
    line.length,
    AROUND,
    (j, a) => tilted(line[j][0] * Math.cos(a), line[j][1], line[j][0] * Math.sin(a)),
    0,
    // Wrapped round, so the canvas never stretches.
    (j, a) => {
      const [r, h] = line[j],
        across = 1 - (2 / Math.PI) * Math.abs(((a + Math.PI) % (2 * Math.PI)) - Math.PI);
      const x = r * 0.88 * across,
        up = Math.min(h, 80) * 0.92 - (r > 63 ? 10 * Math.sqrt(1 - across * across) : 0);
      return [cx + x * Math.cos(roll) + up * Math.sin(roll), 300 + x * Math.sin(roll) - up * Math.cos(roll)];
    },
  );
}
function bag() {
  const [cx, cy, w, h] = [345, 714, 52, 52],
    line = [
      [-17, 0.01],
      [-17, 0.86],
      [-14, 0.97],
      [-8, 1],
      [8, 1],
      [14, 0.97],
      [17, 0.86],
      [17, 0.01],
    ];
  const round = (v: number) => Math.sign(v) * Math.abs(v) ** 0.42;
  return loft(
    empty(),
    line.length,
    32,
    (j, a) => {
      const x = w * line[j][1] * round(Math.cos(a)),
        y = h * line[j][1] * round(Math.sin(a));
      // It hangs a little crooked in the drawing.
      return [cx + x - 0.12 * y, cy - y + 0.12 * x, 100 + line[j][0]];
    },
    0,
    (j, _, p) => {
      const k = 0.94 - Math.max(0, 17 - line[j][0]) * 0.008;
      return [cx + (p[0] - cx) * k, cy + (p[1] - cy) * k];
    },
  );
}
export const solids = {
  head,
  hat,
  body,
  bag,
  armL: () => limb(0),
  armR: () => limb(1),
  legL: () => leg(0),
  legR: () => leg(1),
};

export function solidGeometry(shape: Shape) {
  // Normals are worked out with y up, the way the rig uses them.
  const g = new T.BufferGeometry();
  g.setAttribute(
    "position",
    new T.Float32BufferAttribute(shape.point, 3).applyMatrix4(new T.Matrix4().makeScale(1, -1, 1)),
  );
  g.setIndex(shape.index);
  g.computeVertexNormals();
  g.setAttribute("position", new T.Float32BufferAttribute(shape.point, 3));
  g.setAttribute("skin", new T.Float32BufferAttribute(shape.skin, 2));
  g.setAttribute("woolly", new T.Float32BufferAttribute(shape.woolly, 1));
  return g;
}

/** Strands spread evenly over the whole of a shape, combed down and slightly out from the crown. */
export function solidFur(from: T.BufferGeometry, blade: T.BufferGeometry, per: number) {
  const point = from.getAttribute("position"),
    normal = from.getAttribute("normal"),
    skin = from.getAttribute("skin"),
    woolly = from.getAttribute("woolly"),
    index = from.getIndex()!;
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3(),
    n = new T.Vector3();
  const areas: number[] = [];
  let total = 0;
  for (let i = 0; i < index.count; i += 3) {
    [a, b, c].forEach((v, k) => v.fromBufferAttribute(point, index.getX(i + k)));
    total += b.sub(a).cross(c.sub(a)).length() / 2;
    areas.push(total);
  }
  // The same coat every time.
  let state = 692;
  const random = () => ((state = (state * 16807) % 2147483647) - 1) / 2147483646;
  const count = Math.round(total * per),
    strands: { y: number; root: number[]; lie: number[]; up: number[]; skin: number[] }[] = [];
  for (let i = 0, face = 0; i < count; i++) {
    while (areas[face] < ((i + random()) / count) * total && face < areas.length - 1) face++;
    const corner = [0, 1, 2].map((k) => index.getX(face * 3 + k));
    let u = random(),
      v = random();
    if (u + v > 1) [u, v] = [1 - u, 1 - v];
    const share = [1 - u - v, u, v];
    const mean = (of: T.BufferAttribute | T.InterleavedBufferAttribute, item: number) =>
      corner.reduce((sum, at, k) => sum + share[k] * of.getComponent(at, item), 0);
    n.set(mean(normal, 0), mean(normal, 1), mean(normal, 2)).normalize();
    const x = mean(point, 0),
      y = mean(point, 1),
      z = mean(point, 2);
    // Down along the surface, and hanging free where it curves under him.
    a.set((random() - 0.5) * 0.5, -1, (random() - 0.5) * 0.5);
    a.addScaledVector(n, -Math.min(0.25, a.dot(n))).normalize();
    const seed = random();
    strands.push({
      y: y + (random() - 0.5) * 24,
      root: [x, y, z, seed],
      lie: [a.x, a.y, a.z, 14 + 18 * random()],
      up: [n.x, n.y, n.z],
      skin: [mean(skin, 0), mean(skin, 1), mean(woolly, 0)],
    });
  }
  // Lower fur first: it tucks under the fur above.
  strands.sort((p, q) => q.y - p.y);
  const g = new T.InstancedBufferGeometry();
  g.setAttribute("position", blade.getAttribute("position"));
  g.setIndex(blade.getIndex());
  for (const [name, size] of [
    ["root", 4],
    ["lie", 4],
    ["up", 3],
    ["skin", 3],
  ] as const)
    g.setAttribute(name, new T.InstancedBufferAttribute(new Float32Array(strands.flatMap((s) => s[name])), size));
  g.instanceCount = count;
  return g;
}
