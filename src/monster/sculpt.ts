import * as T from "three";

// Sculpt in the reference camera's coordinates. Each lobe is an ellipsoid
// [centre x, centre y, centre depth, horizontal, vertical, depth radii, roll].
type Lobe = [cx: number, cy: number, cz: number, w: number, h: number, d: number, roll?: number];
type Triple = [number, number, number];
const lobe = ([cx, cy, cz, w, h, d, roll = 0]: Lobe) => {
  const c = Math.cos(roll),
    s = Math.sin(roll);
  return (x: number, y: number) => {
    const u = ((x - cx) * c + (y - cy) * s) / w,
      v = ((y - cy) * c - (x - cx) * s) / h;
    return cz + d * Math.sqrt(Math.max(0, 1 - u * u - v * v));
  };
};
function field(lobes: Lobe[]) {
  const shapes = lobes.map(lobe);
  return (x: number, y: number) => {
    let z = 0;
    for (const shape of shapes) {
      const a = shape(x, y),
        overlap = Math.max(0, 16 - Math.abs(z - a));
      z = Math.max(z, a) + (overlap * overlap) / 64;
    }
    return z;
  };
}
export const skull: Lobe[] = [
  [515, 438, 0, 208, 172, 151],
  [515, 499, 0, 176, 116, 149],
  [515, 465, 0, 64, 51, 166],
  [514, 537, 0, 113, 77, 147],
  [578, 280, 0, 66, 56, 117, 0.25],
  [574, 297, 0, 98, 16, 124, 0.25],
  ...[-1, 1].flatMap((d): Lobe[] => [
    [515 + 109 * d, 516, 0, 96, 84, 148, d * 0.28],
    [515 + 83 * d, 438, 0, 48, 48, 149],
    [515 + 76 * d, 384, 0, 96, 58, 143, d * 0.16],
    [515 + 206 * d, 421, 0, 85, 53, 55, d * 0.04],
    [515 + 168 * d, 333, 0, 48, 63, 55, d * 0.65],
    [515 + 184 * d, 304, 0, 28, 59, 43, d * 0.22],
  ]),
];
export const torso: Lobe[] = [
  [510, 706, 0, 222, 162, 146],
  [515, 703, 0, 147, 130, 163],
  [343, 710, 0, 61, 54, 179, 0.36],
  [346, 683, 0, 54, 30, 183, 0.3],
  [515, 645, 0, 181, 11, 166, -0.43],
  ...[-1, 1].flatMap((d): Lobe[] => [
    [511 + 132 * d, 829, 0, 78, 66, 174],
    [511 + 144 * d, 845, 0, 53, 49, 191],
    ...[-1, 0, 1].map((k): Lobe => [511 + 144 * d + k * 29, 811 + Math.abs(k) * 11, 0, 23, 23, 193]),
  ]),
];
export function limb(d: number): Lobe[] {
  return [
    [512 + d * 176, 643, 0, 67, 115, 98, -d * 0.64],
    [512 + d * 240, 696, 0, 46, 50, 88],
    [512 + d * 213, 662, 0, 71, 73, 100],
  ];
}

// Generate paired front/back surfaces, connected at the contour. Keep the
// UVs in the capture frame so fur and fabric stay attached to the joints.
export function sculpt<M extends T.Mesh = T.Mesh>(
  parent: T.Object3D,
  bounds: [number, number, number, number],
  pivot: Triple,
  lobes: Lobe[],
  material: T.Material,
  step = 5,
  Mesh: new (geometry: T.BufferGeometry, material: T.Material) => M = T.Mesh as never,
) {
  const [x0, y0, x1, y1] = bounds,
    [px, py, pz] = pivot;
  const nx = Math.ceil((x1 - x0) / step),
    ny = Math.ceil((y1 - y0) / step);
  const depth = field(lobes),
    positions: number[] = [],
    uv: number[] = [],
    index: number[] = [],
    weights: number[] = [];
  for (let face = 0; face < 2; face++) {
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) {
        const x = x0 + ((x1 - x0) * i) / nx,
          y = y0 + ((y1 - y0) * j) / ny;
        const z = depth(x, y);
        positions.push(x - px, py - y, (face ? -z * 0.67 - 4 : z) - pz);
        uv.push(x / 1024, 1 - y / 1024);
        weights.push(x, y, z);
        const a = positions.length / 3 - 1,
          b = a - nx - 1;
        if (i && j) index.push(...(face ? [b - 1, b, a, a, a - 1, b - 1] : [b - 1, a - 1, a, a, b, b - 1]));
      }
  }
  const count = positions.length / 6;
  function join(a: number, b: number) {
    index.push(a, b, b + count, b + count, a + count, a);
  }
  for (let i = 0; i < nx; i++) {
    join(i, i + 1);
    join(count - 1 - i, count - 2 - i);
  }
  for (let j = 0; j < ny; j++) {
    const a = j * (nx + 1);
    join(a + nx, a + 2 * nx + 1);
    join(a + nx + 1, a);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  const obj = new Mesh(g, material);
  obj.position.set(px - 512, 891 - py, pz);
  parent.add(obj);
  obj.userData.weights = weights;
  return obj;
}

// Bind in shoulder-local coordinates before the character is scaled or posed.
// Both surfaces use the same rest-axis distance so the fur stays continuous.
export function sculptArm(parent: T.Object3D, d: number, material: T.Material) {
  const arm = sculpt(
    parent,
    d < 0 ? [155, 500, 410, 786] : [615, 500, 869, 786],
    [512 + d * 177, 588, 40],
    limb(d),
    material,
    5,
    T.SkinnedMesh,
  );
  const upper = new T.Bone(),
    elbow = new T.Bone(),
    wrist = new T.Bone();
  arm.add(upper);
  upper.add(elbow);
  elbow.add(wrist);
  elbow.position.set(d * 34, -54, 0);
  wrist.position.set(d * 22, -35, 0);
  const { geometry } = arm;
  const points = geometry.attributes.position;
  const indices = [],
    weights = [];
  for (let i = 0; i < points.count; i++) {
    const along = d * points.getX(i) * 0.53 - points.getY(i) * 0.848;
    const lower = T.MathUtils.smoothstep(along, 24, 98);
    const palm = lower * T.MathUtils.smoothstep(along, 78, 132);
    indices.push(0, 1, 2, 0);
    weights.push(1 - lower, lower - palm, palm, 0);
  }
  geometry.setAttribute("skinIndex", new T.Uint16BufferAttribute(indices, 4));
  geometry.setAttribute("skinWeight", new T.Float32BufferAttribute(weights, 4));
  arm.bind(new T.Skeleton([upper, elbow, wrist]));
  return arm;
}
