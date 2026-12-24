// The light in the room, shared by everything drawn in it. The picture of the room is unwrapped on
// to a simple model of the room, which gives a high dynamic range panorama seen from the rug: soft
// light and reflections for every object come out of that one image.
import * as T from "three";
import { either, real } from "./look";

export type RGB = [number, number, number];

/** The room picture, and the camera it was drawn from. Lengths are in camera heights. */
export const view = { width: 1344, height: 756, x: 672, y: 286, f: 845 };
/** Where the two walls meet, which way each faces, the ceiling, and how far away he sits. */
export const room = {
  corner: [0.482, 3.67],
  left: [0.522, -0.853],
  right: [-0.853, -0.522],
  ceiling: 2.09,
  seat: 2.32,
};

/** Which pixel of the picture shows a point in the room (x right, y up, z away from the viewer). */
export const toPicture = (x: number, y: number, z: number): [number, number] => [
  view.x + (view.f * x) / z,
  view.y - (view.f * (y - 1)) / z,
];

/** Follow a ray to the first wall, the floor or the ceiling. */
export function trace([x, y, z]: RGB, [dx, dy, dz]: RGB): RGB {
  let t = dy < 0 ? -y / dy : dy > 0 ? (room.ceiling - y) / dy : 1e3;
  for (const [nx, nz] of [room.left, room.right]) {
    const toward = dx * nx + dz * nz;
    if (toward < -1e-6) t = Math.min(t, ((room.corner[0] - x) * nx + (room.corner[1] - z) * nz) / toward);
  }
  return [x + dx * t, y + dy * t, z + dz * t];
}

const luminance = ([r, g, b]: RGB) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const step = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
/** A painted lamp stops at white. Give the brightest warm paint back the strength of a real one. */
export function expand(c: RGB): RGB {
  const gain = 1 + 9 * step(0.42, 0.9, luminance(c)) * step(1.1, 1.7, c[0] / Math.max(0.01, c[2]));
  return [c[0] * gain, c[1] * gain, c[2] * gain];
}

// Towards the lights that aren't in the picture's half of the room, y up and z to the viewer.
export const keyLight: RGB = [0.432, 0.514, 0.741];

type Level = { data: Float32Array; width: number; height: number };
/** The direction a texel of the panorama looks in. The middle of it faces the viewer. */
function direction(i: number, j: number, width: number, height: number): RGB {
  const around = ((i + 0.5) / width - 0.5) * 2 * Math.PI,
    up = ((j + 0.5) / height - 0.5) * Math.PI;
  return [Math.sin(around) * Math.cos(up), Math.sin(up), Math.cos(around) * Math.cos(up)];
}

/** The panorama from the rug, and blurred copies of it for ever rougher surfaces. */
export function panorama(picture: (x: number, y: number) => RGB, width = 128): Level[] {
  const first: Level = { data: new Float32Array(width * width * 2), width, height: width / 2 };
  for (let j = 0; j < first.height; j++)
    for (let i = 0; i < width; i++) {
      const d = direction(i, j, width, first.height);
      const [x, y, z] = trace([0, 0.42, room.seat], [d[0], d[1], -d[2]]);
      // The half of the room behind the viewer: dim, with one shaded lamp.
      const lamp = step(0.9, 0.985, d[0] * keyLight[0] + d[1] * keyLight[1] + d[2] * keyLight[2]);
      let c: RGB = y < 0.01 ? [0.05, 0.026, 0.022] : [0.022, 0.034, 0.085];
      const seen = step(0.75, 1.25, z);
      if (seen > 0) {
        const [px, py] = toPicture(x, y, z);
        const inside = seen * (1 - step(0, 260, Math.max(-px, px - view.width, -py, py - view.height)));
        const p = picture(Math.min(view.width - 1, Math.max(0, px)), Math.min(view.height - 1, Math.max(0, py)));
        c = c.map((v, k) => v + (p[k] - v) * inside) as RGB;
      }
      const at = (j * width + i) * 4;
      first.data.set([c[0] + 5.5 * lamp, c[1] + 4 * lamp, c[2] + 2.7 * lamp, 1], at);
    }
  const levels = [first];
  // Two halvings for near-polished surfaces, then a wide lobe for each rougher one.
  while (levels.length < 6) {
    const from = levels[levels.length - 1],
      w = from.width / 2,
      h = from.height / 2,
      data = new Float32Array(w * h * 4);
    if (levels.length < 3)
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++)
          for (let k = 0; k < 4; k++)
            data[(j * w + i) * 4 + k] =
              ([0, 1].reduce(
                (sum, dy) =>
                  sum + [0, 1].reduce((s, dx) => s + from.data[((2 * j + dy) * from.width + 2 * i + dx) * 4 + k], 0),
                0,
              ) as number) / 4;
    else {
      const source = levels[2],
        sharp = [40, 12, 4][levels.length - 3];
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++) {
          const n = direction(i, j, w, h),
            sum = [0, 0, 0];
          let total = 0;
          for (let y = 0; y < source.height; y++)
            for (let x = 0; x < source.width; x++) {
              const l = direction(x, y, source.width, source.height),
                facing = n[0] * l[0] + n[1] * l[1] + n[2] * l[2];
              if (facing <= 0) continue;
              const weight = facing ** sharp * Math.cos(((y + 0.5) / source.height - 0.5) * Math.PI);
              total += weight;
              for (let k = 0; k < 3; k++) sum[k] += weight * source.data[(y * source.width + x) * 4 + k];
            }
          data.set([sum[0] / total, sum[1] / total, sum[2] / total, 1], (j * w + i) * 4);
        }
    }
    levels.push({ data, width: w, height: h });
  }
  return levels;
}

const basis = ([x, y, z]: RGB) => [
  0.282095,
  0.488603 * y,
  0.488603 * z,
  0.488603 * x,
  1.092548 * x * y,
  1.092548 * y * z,
  0.315392 * (3 * z * z - 1),
  1.092548 * x * z,
  0.546274 * (x * x - y * y),
];
/** Soft light from every side as nine colours, the lamps' share kept apart from the night's. */
export function harmonics({ data, width, height }: Level) {
  const lamps = basis([0, 0, 1]).map((): RGB => [0, 0, 0]),
    night = lamps.map((): RGB => [0, 0, 0]);
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const d = direction(i, j, width, height),
        area = ((2 * Math.PI) / width) * (Math.PI / height) * Math.cos(((j + 0.5) / height - 0.5) * Math.PI);
      const at = (j * width + i) * 4,
        c = Array.from(data.subarray(at, at + 3)) as RGB,
        warm = step(1, 1.6, c[0] / Math.max(1e-4, c[2]));
      basis(d).forEach((b, n) => {
        // How much of each band is left once a matt surface has averaged it.
        const k = b * area * (n === 0 ? 1 : n < 4 ? 2 / 3 : 1 / 4);
        for (let h = 0; h < 3; h++) {
          lamps[n][h] += c[h] * k * warm;
          night[n][h] += c[h] * k * (1 - warm);
        }
      });
    }
  return { lamps, night };
}
export const irradiance = (sh: RGB[], n: RGB): RGB =>
  basis(n).reduce<RGB>((sum, b, i) => sum.map((v, k) => v + b * sh[i][k]) as RGB, [0, 0, 0]);

/** One set of uniforms, so a flicker of the lantern reaches everything at once. */
export const sceneLight = {
  env: { value: null as T.Texture | null },
  sh: { value: Array.from({ length: 9 }, () => new T.Vector3()) },
  lamp: { value: 1 },
  moon: { value: 1 },
};
// His eyes adapt to a dark room: this much soft light reaches a surface facing the viewer.
const soft: RGB = [0.33, 0.31, 0.45];
let parts: ReturnType<typeof harmonics> | null = null;
export function setMood({ lamp, moon }: { lamp: number; moon: number }) {
  sceneLight.lamp.value = lamp;
  sceneLight.moon.value = moon;
  if (parts)
    sceneLight.sh.value.forEach((v, i) =>
      v.fromArray(parts!.lamps[i].map((c, k) => c * lamp + parts!.night[i][k] * moon)),
    );
}
/** Build the light from the picture of the room. Without one, a plain dusk. */
export function lightRoom(image: CanvasImageSource | null) {
  // Small enough to be quick, large enough for a fairy light to survive.
  const w = 336,
    h = 189;
  let pixels: Uint8ClampedArray | null = null;
  if (image) {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const c = canvas.getContext("2d", { willReadFrequently: true })!;
    c.drawImage(image, 0, 0, w, h);
    pixels = c.getImageData(0, 0, w, h).data;
  }
  const linear = Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.2);
  const levels = panorama((x, y) => {
    if (!pixels) return [0.05, 0.06, 0.12];
    const sum: RGB = [0, 0, 0],
      i = Math.min(w - 2, Math.floor((x / view.width) * w)),
      j = Math.min(h - 2, Math.floor((y / view.height) * h));
    for (const at of [j * w + i, j * w + i + 1, (j + 1) * w + i, (j + 1) * w + i + 1])
      expand([linear[pixels[at * 4]], linear[pixels[at * 4 + 1]], linear[pixels[at * 4 + 2]]]).forEach(
        (v, k) => (sum[k] += v / 4),
      );
    return sum;
  });
  parts = harmonics(levels[1]);
  // Balance it, as a photographer would, so his lilac still reads as lilac.
  const front = irradiance(parts.lamps, [0, 0, 1]).map((v, k) => v + irradiance(parts!.night, [0, 0, 1])[k]);
  for (const set of [parts.lamps, parts.night])
    for (const c of set) c.forEach((v, k) => (c[k] = (v * soft[k]) / Math.max(0.01, front[k])));
  setMood({ lamp: 1, moon: 1 });

  const half = levels.map(({ data, width, height }) => ({
    data: Uint16Array.from(data, (v) => T.DataUtils.toHalfFloat(Math.min(v, 1000))),
    width,
    height,
  }));
  const env = new T.DataTexture(half[0].data, half[0].width, half[0].height, T.RGBAFormat, T.HalfFloatType);
  env.mipmaps = half as unknown as T.DataTexture["mipmaps"];
  env.wrapS = T.RepeatWrapping;
  env.magFilter = T.LinearFilter;
  env.minFilter = T.LinearMipmapLinearFilter;
  env.needsUpdate = true;
  sceneLight.env.value?.dispose();
  sceneLight.env.value = env;
}

/**
 * Physically based shading for anything facing the viewer: energy-conserving diffuse and GGX
 * highlights from the lamp, with soft light and reflections from the panorama.
 */
export const pbr = /* glsl */ `
uniform sampler2D env;
uniform vec3 sh[9];
uniform float lamp, moon;
const vec3 KEY = vec3(${(real ? [0.64, 0.5, 0.583] : keyLight).join(", ")});
vec3 linear(vec3 c) { return pow(max(c, 0.), vec3(2.2)); }
vec3 irradiance(vec3 n) {
  return max(vec3(0.), sh[0] * .282095 + sh[1] * .488603 * n.y + sh[2] * .488603 * n.z + sh[3] * .488603 * n.x
    + sh[4] * 1.092548 * n.x * n.y + sh[5] * 1.092548 * n.y * n.z + sh[6] * .315392 * (3. * n.z * n.z - 1.)
    + sh[7] * 1.092548 * n.x * n.z + sh[8] * .546274 * (n.x * n.x - n.y * n.y));
}
vec3 mirrored(vec3 r, float rough) {
  vec2 at = vec2(.5 + atan(r.x, r.z) / 6.2831853, .5 + asin(clamp(r.y, -1., 1.)) / 3.14159265);
  return textureLod(env, at, rough * 5.).rgb * mix(moon, lamp, .7);
}
// How much a surface reflects from all round, for its roughness and the angle it is seen at.
vec2 split(float rough, float facing) {
  vec4 r = rough * vec4(-1., -.0275, -.572, .022) + vec4(1., .0425, 1.04, -.04);
  float a = min(r.x * r.x, exp2(-9.28 * facing)) * r.x + r.y;
  return vec2(-1.04, 1.04) * a + r.zw;
}
float highlight(vec3 n, vec3 l, float rough, float f0) {
  vec3 h = normalize(l + vec3(0., 0., 1.));
  float a = rough * rough, nl = max(dot(n, l), 0.), nv = max(n.z, .05), nh = max(dot(n, h), 0.);
  float d = nh * nh * (a * a - 1.) + 1.;
  float fresnel = f0 + (1. - f0) * pow(1. - max(h.z, 0.), 5.);
  return a * a / (d * d) * fresnel * nl * .25 / mix(nl * nv, 1., a * .5 + .1);
}
// fuzz: 0 is a hard surface, 1 a deep coat that light sinks into and wraps around.
// edge: how thin the coat is here, so how much light comes through from behind.
vec3 shade(vec3 albedo, vec3 n, float rough, float ao, float fuzz, float edge) {
  float wrap = ${either(".36", ".5")} * fuzz, facing = clamp((dot(n, KEY) + wrap) / (1. + wrap), 0., 1.);
  ${either(
    // Less light from everywhere and more from the lamp, so his roundness shows.
    `vec3 col = albedo * (irradiance(n) * vec3(.50, .52, .66) * ao * ao + vec3(1.72, 1.28, .98) * mix(facing, facing * facing * 1.15, fuzz) * lamp * mix(1., ao, .7));
  // Light bounced up off the warm rug.
  col += albedo * vec3(.15, .07, .07) * max(0., -n.y) * ao * lamp;`,
    `vec3 col = albedo * (irradiance(n) * ao + vec3(.9, .72, .62) * mix(facing, facing * facing * 1.12, fuzz) * lamp * mix(1., ao, .5));`,
  )}
  vec2 k = split(rough, max(n.z, 0.));
  col += mirrored(reflect(vec3(0., 0., -1.), n), rough) * (.04 * k.x + k.y) * ao * (1. - .75 * fuzz);
  col += vec3(1.3, 1., .76) * highlight(n, KEY, rough, .04) * lamp * ao * (1. - .6 * fuzz);
  float back = edge * edge;
  col += (albedo * .55 + .07) * vec3(.42, .58, 1.) * back * smoothstep(-.15, .75, dot(n.xy, vec2(-.62, .78))) * ${either("3.2", "1.15")} * moon;
  col += (albedo * .75 + .035) * vec3(1., .52, .24) * back * smoothstep(.05, .85, dot(n.xy, vec2(.95, -.05))) * ${either("1.3", ".55")} * lamp;
  return col;
}`;

/** Every material also writes how far each pixel moved, how much of it is solid, and coverage. */
export const motionVertex = /* glsl */ `
varying vec4 nowAt, wasAt;`;
export const motionFragment = /* glsl */ `
layout(location = 1) out highp vec4 motion;
varying vec4 nowAt, wasAt;
vec2 travel() { return (nowAt.xy / nowAt.w - wasAt.xy / wasAt.w) * .5; }`;

/** Note where a mesh was drawn, so the next frame knows how far it has moved. */
export function remember(mesh: T.Mesh, was: { value: T.Matrix4 }) {
  let known = false;
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    if (!known) was.value.multiplyMatrices(camera.matrixWorldInverse, mesh.matrixWorld);
    known = true;
  };
  mesh.onAfterRender = () => was.value.copy(mesh.modelViewMatrix);
}
