// The camera. The scene is drawn in linear light with room for highlights far brighter than white,
// then goes through temporal anti-aliasing, motion blur, bloom and a film curve on its way to the
// screen. Every step can be left out on a slower device.
import * as T from "three";
import { either, real } from "./look";
import { surfaceShader } from "./surface";

export type Quality = {
  /** Pixels per CSS pixel, at most. */
  pixels: number;
  /** Share of his fur that is drawn. */
  fur: number;
  smooth: boolean;
  blur: boolean;
  bloom: number;
  reflect: boolean;
};
// Start sharp. A device that cannot keep up gives up what it will miss least, first.
export const grades: Quality[] = [
  { pixels: 2, fur: 1, smooth: true, blur: true, bloom: 5, reflect: true },
  { pixels: 1.5, fur: 0.8, smooth: true, blur: true, bloom: 5, reflect: true },
  { pixels: 1.2, fur: 0.6, smooth: true, blur: false, bloom: 4, reflect: true },
  { pixels: 1, fur: 0.45, smooth: true, blur: false, bloom: 3, reflect: false },
  { pixels: 1, fur: 0.4, smooth: false, blur: false, bloom: 0, reflect: false },
];
// However sharp the screen is, more than this is work nobody can see.
const mostPixels = 4.2e6;

/** Low-discrepancy points: each frame looks through a slightly different part of the pixel. */
export function halton(index: number, base: number) {
  let f = 1,
    r = 0;
  for (let i = index; i > 0; i = Math.floor(i / base)) {
    f /= base;
    r += f * (i % base);
  }
  return r;
}

const vertexShader = `varying vec2 at;void main(){at=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}`;
const smoothShader = /* glsl */ `
varying vec2 at;
uniform sampler2D now, before, moved;
uniform vec2 texel;
uniform float fresh;
vec3 pack(vec3 c) { c /= 1. + max(c.r, max(c.g, c.b)); return vec3(dot(c, vec3(.25, .5, .25)), dot(c, vec3(.5, 0., -.5)), dot(c, vec3(-.25, .5, -.25))); }
vec3 unpack(vec3 c) { c = vec3(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); return max(vec3(0.), c / max(.001, 1. - max(c.r, max(c.g, c.b)))); }
vec3 history(vec2 uv) {
  // A sharp (Catmull-Rom) look-up, so the picture doesn't soften a little more every frame.
  vec2 p = uv / texel, c = floor(p - .5) + .5, f = p - c;
  vec2 w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f);
  vec2 w = w1 + w2, a = (c - 1.) * texel, b = (c + w2 / w) * texel, d = (c + 2.) * texel;
  vec4 s = vec4(texture2D(before, vec2(b.x, a.y)).rgb, 1.) * w.x * w0.y
    + vec4(texture2D(before, vec2(a.x, b.y)).rgb, 1.) * w0.x * w.y
    + vec4(texture2D(before, b).rgb, 1.) * w.x * w.y
    + vec4(texture2D(before, vec2(d.x, b.y)).rgb, 1.) * w3.x * w.y
    + vec4(texture2D(before, vec2(b.x, d.y)).rgb, 1.) * w.x * w3.y;
  return max(vec3(0.), s.rgb / s.a);
}
void main() {
  vec4 m = texture2D(moved, at);
  for (int i = 0; i < 4; i++) {
    vec4 n = texture2D(moved, at + texel * vec2(i < 2 ? -1. : 1., i % 2 == 0 ? -1. : 1.));
    if (dot(n.xy, n.xy) > dot(m.xy, m.xy)) m.xy = n.xy;
  }
  vec3 centre = vec3(0.), sum = vec3(0.), square = vec3(0.), low = vec3(9.), high = vec3(-9.);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 c = pack(texture2D(now, at + vec2(x, y) * texel).rgb);
    if (x == 0 && y == 0) centre = c;
    sum += c; square += c * c; low = min(low, c); high = max(high, c);
  }
  vec3 mean = sum / 9., spread = sqrt(max(vec3(0.), square / 9. - mean * mean)) * 1.25;
  low = max(low, mean - spread); high = min(high, mean + spread);
  vec2 from = at - m.xy;
  vec3 old = pack(history(from));
  // Pull a colour that no longer belongs here back towards what is around it now.
  vec3 middle = (low + high) * .5, reach = (high - low) * .5 + 1e-4, off = old - middle, over = abs(off / reach);
  old = middle + off / max(1., max(over.x, max(over.y, over.z)));
  // Sparks and flames change faster than they can be followed.
  float loose = clamp(m.a - ${either("max(0., m.z)", "m.z")}, 0., 1.);
  float share = mix(.09, .4, max(loose, min(1., length(m.xy / texel) / 40.)));
  // Off the edge, or a number that isn't one (which would otherwise stay in the picture for good).
  if (!(dot(old, old) < 1e4)) { old = centre; share = 1.; }
  if (from.x < 0. || from.y < 0. || from.x > 1. || from.y > 1.) share = 1.;
  gl_FragColor = vec4(unpack(mix(old, centre, max(share, fresh))), 1.);
}`;
// His colours alone, small and blurred, for the floor to reflect and to shape his shadow.
const mirrorShader = /* glsl */ `
varying vec2 at;
uniform sampler2D now, moved;
uniform vec2 texel;
void main() {
  vec4 sum = vec4(0.);
  for (int i = 0; i < 4; i++) {
    vec2 p = at + texel * vec2(i < 2 ? -1. : 1., i % 2 == 0 ? -1. : 1.);
    float solid = clamp(texture2D(moved, p).z, 0., 1.);
    sum += vec4(min(texture2D(now, p).rgb, 4.) * solid, solid) * .25;
  }
  gl_FragColor = sum;
}`;
const fastestShader = /* glsl */ `
varying vec2 at;
uniform sampler2D from;
uniform vec2 texel;
uniform float reach;
void main() {
  vec2 best = vec2(0.);
  float most = 0.;
  for (float y = -reach; y <= reach; y++) for (float x = -reach; x <= reach; x++) {
    vec2 v = texture2D(from, at + vec2(x, y) * texel).xy;
    float d = dot(v / texel, v / texel);
    if (d > most) { most = d; best = v; }
  }
  gl_FragColor = vec4(best, 0., 1.);
}`;
const downShader = /* glsl */ `
varying vec2 at;
uniform sampler2D from;
uniform vec2 texel;
uniform float first;
vec4 tap(float x, float y) {
  vec3 c = texture2D(from, at + vec2(x, y) * texel).rgb;
  if (first < .5) return vec4(c, 1.);
  float top = max(c.r, max(c.g, c.b)), soft = clamp(top - .7, 0., .9);
  c = min(c * max(top - 1.15, soft * soft * .55) / max(top, .001), 24.);
  // One hot pixel must not set a whole patch flickering.
  return vec4(c, 1.) / (1. + max(c.r, max(c.g, c.b)));
}
void main() {
  vec4 c = (tap(-1., -1.) + tap(1., -1.) + tap(-1., 1.) + tap(1., 1.)) * .125 + tap(0., 0.) * .125
    + (tap(-2., -2.) + tap(2., -2.) + tap(-2., 2.) + tap(2., 2.)) * .03125
    + (tap(0., -2.) + tap(-2., 0.) + tap(2., 0.) + tap(0., 2.)) * .0625;
  gl_FragColor = vec4(c.rgb / max(c.a, .001), 1.);
}`;
const upShader = /* glsl */ `
varying vec2 at;
uniform sampler2D from;
uniform vec2 texel;
uniform float share;
void main() {
  vec3 c = vec3(0.);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++)
    c += texture2D(from, at + vec2(x, y) * texel).rgb * float((2 - abs(x)) * (2 - abs(y))) / 16.;
  gl_FragColor = vec4(c * share, 1.);
}`;
// What the lens leaves out of focus: the room, by its distance (kept below zero where he would be 1).
// Bright lights open into discs, and nothing of him ever smears into what is behind him.
const lensShader = /* glsl */ `
varying vec2 at;
uniform sampler2D from, moved;
uniform vec2 texel;
uniform float reach;
void main() {
  float own = max(0., -texture2D(moved, at).z) * reach;
  vec4 sum = vec4(texture2D(from, at).rgb, 1.) * .02;
  if (texture2D(moved, at).z > .5) own = reach * .3;
  float spin = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2831853;
  for (int i = 0; i < 44; i++) {
    float r = sqrt((float(i) + .5) / 44.), a = float(i) * 2.3999632 + spin * .12;
    vec2 p = at + vec2(cos(a), sin(a)) * r * max(own, 1.) * texel;
    float z = texture2D(moved, p).z, theirs = max(0., -z) * reach;
    float w = (1. - smoothstep(-.02, .12, z)) * clamp(theirs - r * own + 1.5, 0., 1.);
    sum += vec4(min(texture2D(from, p).rgb, 14.), 1.) * w;
  }
  gl_FragColor = vec4(sum.rgb / sum.a, 1.);
}`;
const focusShader = /* glsl */ `
varying vec2 at;
uniform sampler2D from, blurred, moved;
uniform float reach;
void main() {
  float z = texture2D(moved, at).z;
  gl_FragColor = vec4(mix(texture2D(from, at).rgb, texture2D(blurred, at).rgb, smoothstep(.4, 2., max(0., -z) * reach)), 1.);
}`;
const filmShader = /* glsl */ `
varying vec2 at;
uniform sampler2D image, moved, fastest, glow;
uniform vec2 texel;
uniform float shutter, bloom, sharp, time;
float noise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
void main() {
  vec3 c = texture2D(image, at).rgb;
  vec2 path = shutter > 0. ? texture2D(fastest, at).xy * shutter : vec2(0.);
  float far = length(path / texel);
  if (far > 1.) {
    // Smear along the fastest path nearby, but only with things that really crossed this pixel.
    path *= min(1., 36. / far);
    far = min(far, 36.);
    float own = length(texture2D(moved, at).xy / texel) * shutter, offset = noise(gl_FragCoord.xy) - .5;
    vec4 sum = vec4(c, 1.);
    for (int i = 0; i < 10; i++) {
      float t = (float(i) + .5 + offset) / 10. - .5;
      vec2 p = clamp(at + path * t, texel, 1. - texel);
      float reach = max(.5, abs(t) * far), theirs = length(texture2D(moved, p).xy / texel) * shutter;
      float w = clamp(max(own, theirs) / reach - .5, 0., 1.);
      sum += vec4(texture2D(image, p).rgb, 1.) * w;
    }
    c = sum.rgb / sum.a;
  } else if (sharp > 0.) {
    vec3 n = texture2D(image, at + vec2(0., texel.y)).rgb, s = texture2D(image, at - vec2(0., texel.y)).rgb,
      e = texture2D(image, at + vec2(texel.x, 0.)).rgb, w = texture2D(image, at - vec2(texel.x, 0.)).rgb;
    c = clamp(c + (c - (n + s + e + w) * .25) * sharp, min(c, min(min(n, s), min(e, w))), max(c, max(max(n, s), max(e, w))));
  }
  if (bloom > 0.) c += texture2D(glow, at).rgb * bloom;
  vec2 q = at - .5;
  c *= 1. - .34 * smoothstep(.12, .62, dot(q, q));
  // Film: a touch of contrast, cool shadows and warm lights, then a long shoulder. Midtones stay
  // where they were painted; anything brighter rolls off towards white instead of clipping.
  c = .18 * pow(max(c, 0.) / .18, vec3(1.07, 1.06, 1.045));
  c *= mix(vec3(.965, .985, 1.05), vec3(1.025, 1., .97), smoothstep(.02, .5, dot(c, vec3(.2126, .7152, .0722))));
  float peak = max(c.r, max(c.g, c.b));
  if (peak > .6) {
    float to = 1. - .16 / (peak - .6 + .4);
    c *= to / peak;
    c = mix(vec3(to), c, 1. / (1. + .13 * (peak - to)));
  }
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c));
  float grain = noise(gl_FragCoord.xy + 5.588 * mod(time, 64.)) - .5;
  c += grain * (.004 + .014 * (1. - smoothstep(.0, .7, dot(c, vec3(.333)))));
  gl_FragColor = vec4(c, 1.);
}`;

type Uniforms = Record<string, T.IUniform>;
export type Pipeline = ReturnType<typeof makePipeline>;
export function makePipeline(renderer: T.WebGLRenderer) {
  renderer.autoClear = false;
  // Every current browser can draw to half floats. Without them there is no motion or headroom,
  // but still a picture.
  const deep =
    renderer.extensions.has("EXT_color_buffer_float") || renderer.extensions.has("EXT_color_buffer_half_float");
  const options = {
    type: deep ? T.HalfFloatType : T.UnsignedByteType,
    depthBuffer: false,
    generateMipmaps: false,
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
  };
  const target = (more: T.RenderTargetOptions = {}) => new T.WebGLRenderTarget(1, 1, { ...options, ...more });
  const drawn = target({ count: 2, depthBuffer: true }),
    kept = [target(), target()],
    mirror = target({ generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter }),
    tiles = [target(), target()].map((t) => {
      t.texture.minFilter = t.texture.magFilter = T.NearestFilter;
      return t;
    }),
    glows = Array.from({ length: 5 }, () => target()),
    soft = target(),
    focused = target();

  const flat = new T.OrthographicCamera(),
    triangle = new T.BufferGeometry(),
    stage = new T.Scene(),
    sheet = new T.Mesh(triangle);
  triangle.setAttribute("position", new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  sheet.frustumCulled = false;
  stage.add(sheet);
  function pass<U extends Uniforms>(fragmentShader: string, uniforms: U, add = false) {
    const material = new T.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
      blending: add ? T.CustomBlending : T.NoBlending,
      blendSrc: T.OneFactor,
      blendDst: T.OneFactor,
    });
    return {
      uniforms,
      draw(to: T.WebGLRenderTarget | null) {
        sheet.material = material;
        renderer.setRenderTarget(to);
        renderer.render(stage, flat);
      },
    };
  }
  const map = () => ({ value: null as T.Texture | null }),
    pair = () => ({ value: new T.Vector2() }),
    [image, moved] = drawn.textures;
  const smoothing = pass(smoothShader, {
      now: { value: image },
      before: map(),
      moved: { value: moved },
      texel: pair(),
      fresh: { value: 1 },
    }),
    mirroring = pass(mirrorShader, { now: { value: image }, moved: { value: moved }, texel: pair() }),
    lens = pass(lensShader, { from: map(), moved: { value: moved }, texel: pair(), reach: { value: 1 } }),
    focus = pass(focusShader, {
      from: map(),
      blurred: { value: soft.texture },
      moved: { value: moved },
      reach: { value: 1 },
    }),
    fastest = pass(fastestShader, { from: map(), texel: pair(), reach: { value: 1 } }),
    down = pass(downShader, { from: map(), texel: pair(), first: { value: 0 } }),
    up = pass(upShader, { from: map(), texel: pair(), share: { value: 1 } }, true),
    film = pass(filmShader, {
      image: map(),
      moved: { value: moved },
      fastest: { value: tiles[1].texture },
      glow: { value: glows[0].texture },
      texel: pair(),
      shutter: { value: 0 },
      bloom: { value: 0 },
      sharp: { value: 0 },
      time: { value: 0 },
    });

  // What was worked out on the graphics card is gone if the browser takes the card away for a while.
  const baked: (() => void)[] = [];
  renderer.domElement.addEventListener("webglcontextrestored", () => {
    baked.forEach((draw) => draw());
    fresh = true;
  });
  let quality = grades[0],
    frame = 0,
    fresh = true,
    width = 1,
    height = 1;
  const texel = (u: T.IUniform<T.Vector2>, of: { width: number; height: number }) =>
    u.value.set(1 / of.width, 1 / of.height);
  const lensOn = () => real && deep && quality.bloom > 3;
  const smoothOn = () => quality.smooth && deep;
  return {
    /** What he looks like, small and blurred, a frame ago. */
    mirror: mirror.texture,
    get reflects() {
      return quality.reflect && deep;
    },
    resize(W: number, H: number, next: Quality) {
      quality = next;
      const ratio = Math.min(devicePixelRatio, quality.pixels, Math.sqrt(mostPixels / (W * H)));
      renderer.setPixelRatio(ratio);
      renderer.setSize(W, H);
      const size = renderer.getDrawingBufferSize(new T.Vector2());
      width = size.x;
      height = size.y;
      const part = (t: T.WebGLRenderTarget, n: number, used = true) =>
        t.setSize(used ? Math.max(1, Math.ceil(width / n)) : 1, used ? Math.max(1, Math.ceil(height / n)) : 1);
      part(drawn, 1);
      kept.forEach((t) => part(t, 1, smoothOn()));
      part(mirror, 4);
      part(soft, 2, lensOn());
      part(focused, 1, lensOn());
      tiles.forEach((t) => part(t, 16, quality.blur && deep));
      glows.forEach((t, i) => part(t, 2 ** (i + 1), i < quality.bloom));
      fresh = true;
    },
    /** Compile everything now, against the kind of target it will be drawn to. */
    warm(scene: T.Scene, cam: T.Camera) {
      renderer.setRenderTarget(drawn);
      renderer.compile(scene, cam);
      renderer.setRenderTarget(null);
    },
    render(scene: T.Scene, cam: T.PerspectiveCamera, { dt, still }: { dt: number; still: boolean }) {
      frame++;
      // After a pause the last picture has nothing to do with this one.
      if (dt > 0.3) fresh = true;
      const e = cam.projectionMatrix.elements;
      if (smoothOn()) {
        e[8] += ((halton((frame % 8) + 1, 2) - 0.5) * 2) / width;
        e[9] += ((halton((frame % 8) + 1, 3) - 0.5) * 2) / height;
      }
      renderer.setRenderTarget(drawn);
      renderer.clear();
      renderer.render(scene, cam);
      cam.updateProjectionMatrix();

      if (quality.reflect || frame % 2) {
        texel(mirroring.uniforms.texel, drawn);
        mirroring.draw(mirror);
      }
      let picture = image;
      if (smoothOn()) {
        const [to, from] = [kept[frame % 2], kept[1 - (frame % 2)]];
        smoothing.uniforms.before.value = from.texture;
        smoothing.uniforms.fresh.value = fresh ? 1 : 0;
        texel(smoothing.uniforms.texel, drawn);
        smoothing.draw(to);
        picture = to.texture;
      }
      fresh = false;
      if (lensOn()) {
        // A hint of depth, with the room still crisp. In step with the picture's height, to look the same on every screen.
        const reach = height * 0.004 * cam.zoom;
        lens.uniforms.from.value = focus.uniforms.from.value = picture;
        lens.uniforms.reach.value = focus.uniforms.reach.value = reach;
        texel(lens.uniforms.texel, drawn);
        lens.draw(soft);
        focus.draw(focused);
        picture = focused.texture;
      }
      const blurring = quality.blur && deep && !still;
      if (blurring) {
        fastest.uniforms.from.value = moved;
        fastest.uniforms.texel.value.set(4 / width, 4 / height);
        fastest.uniforms.reach.value = 2;
        fastest.draw(tiles[0]);
        fastest.uniforms.from.value = tiles[0].texture;
        texel(fastest.uniforms.texel, tiles[0]);
        fastest.uniforms.reach.value = 1;
        fastest.draw(tiles[1]);
      }
      for (let i = 0; i < quality.bloom; i++) {
        down.uniforms.from.value = i ? glows[i - 1].texture : picture;
        texel(down.uniforms.texel, i ? glows[i - 1] : drawn);
        down.uniforms.first.value = i ? 0 : 1;
        down.draw(glows[i]);
      }
      for (let i = quality.bloom - 1; i > 0; i--) {
        up.uniforms.from.value = glows[i].texture;
        texel(up.uniforms.texel, glows[i]);
        up.uniforms.share.value = 0.8;
        up.draw(glows[i - 1]);
      }
      const u = film.uniforms;
      u.image.value = picture;
      texel(u.texel, drawn);
      // The shutter stays open for a hundredth of a second, whatever the frame rate.
      u.shutter.value = blurring ? Math.min(0.7, 0.01 / Math.max(dt, 0.004)) : 0;
      u.bloom.value = quality.bloom ? 0.11 : 0;
      u.sharp.value = smoothOn() ? 0.35 : 0;
      u.time.value = still ? 0 : frame % 64;
      film.draw(null);
    },
    /** Work out a picture's normal and roughness map from its paint, once, on the graphics card. */
    surface(from: T.Texture, relief: number) {
      const { width: w, height: h } = from.image as { width: number; height: number };
      const to = new T.WebGLRenderTarget(w, h, {
        depthBuffer: false,
        generateMipmaps: true,
        minFilter: T.LinearMipmapLinearFilter,
        anisotropy: 4,
      });
      const bake = pass(surfaceShader, {
        from: { value: from },
        texel: { value: new T.Vector2(1 / w, 1 / h) },
        relief: { value: relief },
      });
      const draw = () => {
        bake.draw(to);
        renderer.setRenderTarget(null);
      };
      draw();
      baked.push(draw);
      return to.texture;
    },
  };
}
