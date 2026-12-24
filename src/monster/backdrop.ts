// The bedroom. It is one picture, but the shader knows where the floor and walls are in it, so his
// shadow falls across the boards, the varnish reflects him and the far corner sinks into the haze.
import * as T from "three";
import { either } from "./look";
import { motionFragment, motionVertex, pbr, remember, room, sceneLight, view } from "./light";

// The picture, with as much floor again below it.
export const sheet = { width: view.width, height: view.height * 2 };
/** The windows, in units of the picture's width / 900. */
export const panes = [
  "M121 65L145 67V161L100 160Z M153 68L184 71L200 163L153 161Z M94 169L145 170V265L101.5 267L95.2 230L94 217Z M154 171L199 172V262L154 265Z",
  "M381 88L402 90V169L363 168Z M410 91L447 95L453 171L411 170Z M356.6 176L403 178V253L364.5 255L359.2 231L356.6 213Z M411 178L452 179V249L411 252Z",
].map((path) => new Path2D(path));

/** What is where in the picture: red for floorboards, green for the rug, blue for glass. */
function materials() {
  const canvas = document.createElement("canvas");
  canvas.width = sheet.width / 4;
  canvas.height = sheet.height / 4;
  const c = canvas.getContext("2d")!;
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.scale(0.25, 0.25);
  const fill = (color: string, path: string) => {
    c.fillStyle = color;
    c.fill(new Path2D(path));
  };
  fill(
    "#f00",
    `M0 640L38 625L44 712L105 728L226 668L234 642L252 642L462 603V575L600 555L614 567L690 553L858 612L930 586L932 612L1070 663L1088 655L1095 706L1150 717L1190 690L1285 722L1344 745V${sheet.height}H0Z`,
  );
  fill("#000", "M168 702L250 650L334 632L402 690L325 727L240 729Z");
  c.fillStyle = "#0f0";
  c.beginPath();
  c.ellipse(680, 653, 179, 76, 0, 0, 7);
  c.fill();
  c.scale(view.width / 900, view.width / 900);
  c.fillStyle = "#00f";
  for (const pane of panes) c.fill(pane);
  return new T.CanvasTexture(canvas);
}

const vec = (v: number[]) => `vec${v.length}(${v.map((x) => x.toFixed(4)).join(", ")})`;
const vertexShader = /* glsl */ `
uniform mat4 wasView;
uniform vec4 spread; // the picture's size and middle on the screen, in CSS pixels
varying vec2 ${either("picture, hung", "at, css")};
${motionVertex}
void main() {
  ${either("picture", "at")} = uv;
  ${either("hung", "css")} = position.xy * spread.xy + spread.zw;
  nowAt = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  wasAt = projectionMatrix * wasView * vec4(position, 1.);
  gl_Position = nowAt;
}`;
const fragmentShader = /* glsl */ `
uniform sampler2D map, glow, materials, surface, mirror;
uniform vec4 spread, shadow[4]; // x, y, half width, half height
uniform vec4 strength;
uniform vec2 screen;
${either("uniform vec4 lens; // the camera: x, y, zoom, and how far off the picture hangs")}
uniform float detail, reflects, time;
${either("varying vec2 picture, hung;", "varying vec2 at, css;")}
${motionFragment}
${pbr}
const vec2 SHEET = ${vec([sheet.width, sheet.height])};
const vec2 CORNER = ${vec(room.corner)}, LEFT = ${vec(room.left)}, RIGHT = ${vec(room.right)};
const float SEAT = ${room.seat.toFixed(3)};
vec3 surfaceAt(vec3 from, vec3 ray) {
  float t = 1e3, k = dot(ray.xz, LEFT);
  if (ray.y < 0.) t = -from.y / ray.y;
  if (k < -1e-4) t = min(t, dot(CORNER - from.xz, LEFT) / k);
  k = dot(ray.xz, RIGHT);
  if (k < -1e-4) t = min(t, dot(CORNER - from.xz, RIGHT) / k);
  return from + ray * t;
}
vec2 toSheet(vec3 p) {
  vec2 px = ${vec([view.x, view.y])} + ${view.f.toFixed(1)} * vec2(p.x, 1. - p.y) / max(.05, p.z);
  return vec2(px.x, SHEET.y - px.y) / SHEET;
}
vec3 glowing(vec3 c, float gain) {
  float bright = smoothstep(.42, .9, dot(c, vec3(.2126, .7152, .0722))) * smoothstep(1.1, 1.7, c.r / max(.01, c.b));
  return c * (1. + gain * bright);
}
// Him, as seen through a point in the room level with where he sits.
vec4 him(vec3 p, float blur) {
  vec2 uv = ((toSheet(p) - .5) * spread.xy + spread.zw${either(" - lens.xy")}) ${either("* lens.z ")}/ screen + .5;
  if (uv.x < 0. || uv.x > 1. || uv.y < 0. || uv.y > 1.) return vec4(0.);
  return textureLod(mirror, uv, blur);
}
${either(`
float depthAt(vec2 at) {
  vec2 px = vec2(at.x, 1. - at.y) * SHEET;
  return surfaceAt(vec3(0., 1., 0.), vec3((px.x - ${view.x}.) / ${view.f}., (${view.y}. - px.y) / ${view.f}., 1.)).z;
}`)}
void main() {
  ${either(
    // Near things slide past further than far ones as the camera moves.
    `vec2 rest = hung, shift, at = picture;
  for (int i = 0; i < 3; i++) {
    shift = lens.xy * (SEAT / max(.6, depthAt(at)) - 1. / lens.w);
    at = clamp(picture + shift / spread.xy, .001, .999);
  }
  vec2 css = rest + shift;`,
  )}
  motion = vec4(travel(), 0., 0.);
  vec2 px = vec2(at.x, 1. - at.y) * SHEET;
  vec3 c = texture2D(map, at).rgb;
  if (detail < .5) { gl_FragColor = vec4(linear(c), 1.); return; }
  // Clouds, meteors and fairy lights are painted over the top 360 of its 1012.5 units.
  float down = (1. - at.y) * ${(1012.5 / 360).toFixed(4)};
  float sparkle = 0.;
  if (down < 1.) {
    vec4 g = texture2D(glow, vec2(at.x, 1. - down));
    c = mix(c, g.rgb, g.a);
    sparkle = g.a;
  }
  c = glowing(linear(c), 1.6 + 5. * sparkle);
  vec3 is = texture2D(materials, at).rgb;
  vec4 s = texture2D(surface, at);
  vec2 slope = s.xy * 2. - 1.;
  float floorHere = max(is.r, is.g);

  vec3 eye = vec3(0., 1., 0.), ray = normalize(vec3((px.x - ${view.x}.) / ${view.f}., (${view.y}. - px.y) / ${view.f}., 1.));
  vec3 p = surfaceAt(eye, ray);
  ${either(
    // Out of focus by how far it is from where he sits.
    "motion.z = -clamp(abs(1. / SEAT - 1. / max(.6, p.z)) * 3.6 - .03, 0., 1.);",
  )}
  // The paint's own relief catches the lamp as it flickers.
  c *= 1. + clamp(dot(slope, vec2(-.42, -.62)), -.4, .4) * .42 * (1. - is.b) * lamp;
  float warm = smoothstep(.9, 1.8, c.r / max(.004, c.b));
  c *= mix(1., mix(moon, lamp, warm), .5);

  if (floorHere > .01) {
    vec3 shade = vec3(1.);
    // The bedside lamp is up on the right in front, the lantern low down behind him.
    if (p.z > SEAT) {
      float t = (p.z - SEAT) / .741;
      shade -= vec3(.46, .43, .34) * him(p + vec3(.432, .514, -.741) * t, 1. + 2.2 * t).a * smoothstep(2.4, .3, t);
    } else {
      float t = (SEAT - p.z) / (3.2 - p.z);
      vec3 through = mix(p, vec3(-.17, .36, 3.2), t);
      shade -= vec3(.42, .36, .24) * him(through, 2.2 + 3. * t).a * smoothstep(.75, .1, t);
    }
    c *= mix(vec3(1.), max(shade, vec3(0.)), floorHere);
    float open = 1.;
    for (int i = 0; i < 4; i++) {
      float soft = 1. - smoothstep(0., 1., length((css - shadow[i].xy) / shadow[i].zw));
      open *= 1. - .96 * pow(soft, 1.25) * strength[i];
    }
    c *= pow(open, 1.5) * vec3(1., .985, 1.02);
    // Varnish: sharp near what it reflects, softer further off, stronger at a glancing angle.
    if (reflects > .5 && is.r > .01) {
      vec3 n = normalize(vec3(-slope.x * .22, 1., -slope.y * .22)), r = reflect(ray, n);
      r.y = abs(r.y);
      vec3 away = surfaceAt(p, r);
      float far = distance(away, p);
      vec3 seen = glowing(linear(textureLod(map, clamp(toSheet(away), .002, .998), 2.5 + far).rgb), 5.);
      if (p.z < SEAT && r.z > .02) {
        float t = (SEAT - p.z) / r.z;
        vec4 m = him(p + r * t, clamp(.8 + 2.4 * t, 0., 6.));
        seen = seen * (1. - m.a) + m.rgb;
      }
      float rough = clamp(.18 + s.z * .5, .2, .8), facing = clamp(dot(-ray, n), 0., 1.);
      float fresnel = .04 + (max(1. - rough, .04) - .04) * pow(1. - facing, 5.);
      c = mix(c, seen, clamp(fresnel * 1.6, 0., 1.) * is.r * open);
    }
  }
  if (is.b > .01) c += mirrored(reflect(vec3(ray.xy, -ray.z), vec3(.522, 0., .853)), .12) * .05 * is.b;

  ${either(
    // The lamp lights the rug, and the corners of the room are left to the night.
    `float pool = distance(p, vec3(.12, .3, SEAT));
  c *= mix(vec3(1.16, 1.08, 1.), vec3(.50, .56, .74), smoothstep(.35, 2.5, pool) * (1. - .8 * warm) * (1. - is.b));`,
  )}
  // Air: distance fades towards the night, and moonlight slants in from both windows.
  float far = distance(p, eye);
  c = mix(c, vec3(.034, .05, .115) * mix(1., moon, .6), 1. - exp(-max(0., far - 1.7) * .05));
  float beams = 0.;
  for (int i = 0; i < 2; i++) {
    vec2 window = i == 0 ? vec2(140., 300.) : vec2(540., 685.);
    float fall = px.y - 150., across = (px.x - fall * .5 - window.x) / (window.y - window.x);
    beams += smoothstep(-.12, .2, across) * smoothstep(1.12, .8, across) * smoothstep(0., 190., fall) * smoothstep(560., 200., fall)
      * (.8 + .2 * sin(across * 19. + time * .11 + float(i))) * (.85 + .15 * sin(px.y * .021 - time * .17));
  }
  c += vec3(.016, .026, .058) * beams * moon;
  ${either(
    // Darker behind the words at the top and the buttons below. The page lays this over him too: here he
    // and his note stay clear of it.
    `float up = nowAt.y / nowAt.w * .5 + .5;
  c = mix(c, vec3(.0021, .0052, .0252), 1. - pow(1. - .6 * clamp((up - .54) / .46, 0., 1.), 2.2));
  c = mix(c, vec3(.0052, .0033, .016), 1. - pow(1. - .74 * clamp((.3 - up) / .3, 0., 1.), 2.2));`,
  )}
  gl_FragColor = vec4(c, 1.);
}`;

export type Backdrop = ReturnType<typeof makeBackdrop>;
export function makeBackdrop(scene: T.Scene) {
  const map = () => ({ value: null as T.Texture | null });
  const was = { value: new T.Matrix4() };
  const plain = new T.DataTexture(new Uint8Array([38, 54, 92, 255]), 1, 1);
  plain.needsUpdate = true;
  const uniforms = {
    ...sceneLight,
    map: { value: plain as T.Texture },
    glow: map(),
    materials: map(),
    surface: map(),
    mirror: map(),
    wasView: was,
    spread: { value: new T.Vector4() },
    // Where fur meets floor, in CSS pixels.
    shadow: { value: Array.from({ length: 4 }, () => new T.Vector4(0, 0, 1, 1)) },
    strength: { value: [0, 0, 0, 0] },
    screen: { value: new T.Vector2(1, 1) },
    lens: { value: new T.Vector4(0, 0, 1, 1) },
    detail: { value: 0 },
    reflects: { value: 0 },
    time: { value: 0 },
  };
  const mesh = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
      blending: T.NoBlending,
    }),
  );
  mesh.position.z = -500;
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;
  remember(mesh, was);
  scene.add(mesh);
  return {
    mesh,
    uniforms,
    /** Hang the picture once it has loaded, with the relief worked out from it. */
    show(picture: HTMLCanvasElement, relief: (map: T.Texture) => T.Texture) {
      const t = new T.CanvasTexture(picture);
      t.anisotropy = 4;
      uniforms.map.value = t;
      uniforms.materials.value = materials();
      uniforms.surface.value = relief(t);
      uniforms.detail.value = 1;
    },
    /** A soft contact shadow, by its middle, size and strength from 0 to 1. */
    contact(i: number, x: number, y: number, width: number, height: number, strength: number) {
      uniforms.shadow.value[i].set(x, y, Math.max(0.01, width / 2), Math.max(0.01, height / 2));
      uniforms.strength.value[i] = strength;
    },
  };
}
