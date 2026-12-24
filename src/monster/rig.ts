import { either } from "./look";
import { asset } from "@/lib/asset";
import * as T from "three";
import { smooth } from "./motion";
import data from "./rig.json";
import { motionFragment, motionVertex, pbr, sceneLight } from "./light";
import { BOW, ELBOW, marks, REST, SHOULDER } from "./arm";
import { BAG, FLAP, HAT, LEG, solidFur, solidGeometry, solids } from "./solid";

// The character is a stack of soft-edged layers cut from the reference art
// (see art/build.py). Every vertex keeps its art coordinate, so bending the
// mesh, painting the face and growing the fur all share one frame: art pixels
// with the seat at [512, 891]. The rig itself is y-up around that seat.
// Layers only have a front, so when he twirls they hand over to rounded shapes
// (see solid.ts) that move the same way and wear the same art, with the plain
// coat on every side that was never drawn.
const SEAT = [512, 891];
type Layer = "head" | "hat" | "body" | "bag" | "armL" | "armR" | "legL" | "legR";
type Depth = (x: number, y: number) => number;
const bump = (x: number, y: number, cx: number, cy: number, w: number, h: number) =>
  Math.exp(-(((x - cx) / w) ** 2) - ((y - cy) / h) ** 2);
const depths: Record<Exclude<Layer, "hat" | "bag">, Depth> = {
  head: (x, y) =>
    150 * bump(x, y, 514, 446, 214, 176) +
    26 * bump(x, y, 514, 512, 92, 48) -
    34 * Math.min(1, Math.max(0, (Math.abs(x - 514) - 170) / 70)),
  body: (x, y) => 118 * bump(x, y, 512, 715, 226, 176),
  armL: (x, y) => 46 + 34 * bump(x, y, 268, 640, 70, 90),
  armR: (x, y) => 46 + 34 * bump(x, y, 758, 640, 70, 90),
  legL: (x, y) => 128 + 30 * bump(x, y, 380, 830, 70, 60),
  legR: (x, y) => 128 + 30 * bump(x, y, 648, 830, 70, 60),
};

const glsl = (...v: number[]) => v.map((x) => x.toFixed(5)).join(", ");
const place = /* glsl */ `
#define ELBOW ${ELBOW.toFixed(3)}
#define HEEL ${LEG.heel.toFixed(1)}
#define HIP ${LEG.hip.toFixed(1)}
uniform vec3 pivot, move, turn;
uniform vec2 stretch, facing;
uniform float inset;
vec2 spin(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }
#ifdef HEAD
uniform vec3 brow;
uniform vec2 puff, ears;
uniform float drop, chewX, cheek;
#endif
#ifdef HAT
// How far it is off his head, its tilt, and how its brim and crown are bent (see loose.ts).
uniform float hat;
uniform vec3 tilt, crown;
uniform vec4 brim;
#define HAT_AT vec3(${glsl(...HAT.at)})
#define HAT_AXES mat3(${glsl(...HAT.axes.flat())})
#endif
#ifdef BAG
uniform vec2 flap;
uniform vec4 sag;
uniform float note;
// Where on his front the strap goes on from.
uniform vec3 tie;
#define BAG_AT vec3(${glsl(...BAG.at)})
#define BAG_AXES mat3(${glsl(...BAG.axes.flat())})
// Carry on for a length while turning: p is height and depth, a the way we are going.
void coil(inout vec2 p, inout float a, inout float left, float len, float turned) {
  float t = clamp(left, -2., len), b = a + turned * t / len;
  p += abs(b - a) < 1e-4 ? t * vec2(sin(a), cos(a)) : t * vec2(cos(a) - cos(b), sin(b) - sin(a)) / (b - a);
  a = b;
  left -= t;
}
#endif
#ifdef BODY
uniform float sway, breath, belly;
uniform vec2 jiggle;
#endif
#ifdef LIMB
uniform vec3 axis;
uniform vec2 reach, joint;
uniform vec4 marks;
uniform float curl, wrist, hinge, bow, cut;
float bent = 0.;
// Carry on along an arc: p and a are where we are and the way we face.
void arc(inout vec2 p, inout float a, inout float left, float len, float turned) {
  float t = min(left, len), b = a + turned * t / len;
  p += abs(b - a) < 1e-4 ? t * vec2(cos(a), sin(a)) : t * vec2(sin(b) - sin(a), cos(a) - cos(b)) / (b - a);
  a = b;
  left -= t;
}
#endif
#ifdef LEG
uniform vec2 toes;
#endif
#ifdef STEP
// A standing leg: the foot is stiff and stays where it is put, the top goes with his hip, and all
// between them gives. The foot turns about its heel.
uniform vec3 heel, hip, tread; // tread: toes up, toes out, bulge
float planted = 1.;
vec3 trodden(vec3 v, float aside) {
  v.yz = vec2(cos(tread.x) * v.y + sin(tread.x) * v.z, cos(tread.x) * v.z - sin(tread.x) * v.y);
  v.xz = vec2(cos(aside) * v.x + sin(aside) * v.z, cos(aside) * v.z - sin(aside) * v.x);
  return v;
}
vec3 stood(vec3 v) {
  // Fur lies down on the floor instead of going through it.
  v.y = max(v.y, 0.);
  float knee = smoothstep(24., 128., v.y);
  planted = 1. - knee;
  v.xz *= 1. + tread.z * 4. * knee * planted;
  return mix(heel + trodden(v + vec3(0., 0., HEEL), tread.y), hip + trodden(v - vec3(0., HIP, 0.), 0.), knee);
}
#endif
// The whole of him, turned round where he stands.
vec2 whirled(vec2 v) { return vec2(facing.x * v.x + facing.y * v.y, facing.x * v.y - facing.y * v.x); }
vec3 place(vec2 q, float z) {
#ifdef HEAD
  float d = q.x - 514., ax = abs(d), s = d < 0. ? -1. : 1.;
  vec2 k = (vec2(ax, q.y) - vec2(84., 394.)) / vec2(50., 25.);
  float w = exp(-dot(k, k));
  q.y -= w * ((s < 0. ? brow.x : brow.y) * 11. + brow.z * (smoothstep(125., 40., ax) - .42) * 15.);
  k = (vec2(d, q.y) - vec2(0., 566.)) / vec2(112., 45.);
  w = exp(-dot(k, k));
  q += w * vec2(chewX * 11., drop * 17.);
  z += w * drop * 8.;
  k = (vec2(ax, q.y) - vec2(118., 506.)) / vec2(58., 46.);
  w = exp(-dot(k, k));
  float full = s < 0. ? puff.x : puff.y;
  q.x += s * w * full * 16.;
  q.y -= w * (full * 3. + cheek * 7.);
  z += w * full * 24.;
  w = smoothstep(176., 262., ax) * smoothstep(340., 372., q.y);
  k = vec2(514. + 176. * s, 428.);
  q = k + spin(q - k, w * (s < 0. ? ears.x : -ears.y));
#endif
#ifdef HAT
  vec3 l = vec3(q.x, -q.y, z);
  float r = length(l.xz), up = clamp(l.y / 72., 0., 1.);
  vec2 way = l.xz / max(r, 1e-3);
  // The further out, the easier the brim bends, and bending draws its edge in.
  float edge = max(0., r - 60.) / 38.,
    flex = pow(edge, 1.4) * (brim.x + brim.y * way.x + brim.z * way.y + brim.w * (way.x * way.x - way.y * way.y));
  l.y += flex;
  l.xz -= way * flex * flex * .012 * edge;
  l.y *= 1. + crown.x * step(0., l.y);
  l.xz *= 1. - .45 * crown.x * (.4 + .6 * sin(3.14159 * min(1., up + .25)));
  l.xz += crown.yz * up * up;
  l.xz = vec2(cos(tilt.y) * l.x + sin(tilt.y) * l.z, cos(tilt.y) * l.z - sin(tilt.y) * l.x);
  // It tips about a point inside his head, so it slides over the curve of it.
  l = HAT_AXES * l + vec3(HAT_AT.x - 566., 318. - HAT_AT.y, HAT_AT.z);
#ifdef FRONT
  // As far forward as the drawing of his head, which it has to move with.
  l.z += 45.;
#endif
  l.yz = vec2(cos(tilt.x) * l.y - sin(tilt.x) * l.z, sin(tilt.x) * l.y + cos(tilt.x) * l.z);
  l.xy = spin(l.xy, tilt.z);
  q = vec2(566. + l.x, 318. - l.y - hat);
  z = l.z;
#endif
#ifdef BAG
  vec3 l = vec3(q.x, -q.y, z);
  if (woolly > 5.5) l = vec3(${glsl(BAG.wide / 2 - 3)}, ${glsl(BAG.top - 20)}, 0.);
  else if (woolly > 4.) l += vec3(note * .12, note, 0.);
  else if (woolly > 1.5) {
    // The flap: over the top, round the front edge and down. It loosens as it opens.
    float a = flap.x, left = q.y;
    vec2 p = vec2(${glsl(BAG.top + 0.6, -BAG.deep / 2)});
    coil(p, a, left, ${glsl(FLAP.fold - FLAP.bend / 2 - 1)}, .25 * flap.y);
    coil(p, a, left, ${glsl(FLAP.bend)}, -mix(1.571, .35, smoothstep(0., 1.8, flap.x)));
    coil(p, a, left, 80., flap.y * (flap.x < .1 ? .3 : 1.));
    p += z * vec2(cos(a), -sin(a));
    l = vec3(q.x, p);
  }
  // The strap holds its top. The rest of it is soft, and full.
  float low = clamp((${glsl(BAG.top)} - l.y) / ${glsl(BAG.high)}, 0., 1.);
  l.xz *= 1. + sag.w * sin(3.14159 * low) - .5 * sag.z * low;
  l.y -= sag.z * low * ${glsl(BAG.high)};
  l.xz += sag.xy * low * low;
  l.y += .012 * sag.x * low * l.x;
  l = BAG_AXES * l;
  q = vec2(BAG_AT.x + l.x, BAG_AT.y - l.y);
  z = BAG_AT.z + l.z;
#endif
#ifdef BODY
  float up = (891. - q.y), h = clamp(up / 330., 0., 1.2);
  vec2 k = (q - vec2(512., 730.)) / vec2(150., 105.);
  float w = exp(-dot(k, k));
  q.x += (q.x - 512.) * (breath * .022 * h + belly * .075 * w) + sway * h * h + jiggle.x * w;
  q.y -= breath * 6. * h + jiggle.y * w;
#ifdef SOLID
  w *= smoothstep(-20., 60., z);
#endif
  z += (breath * 9. + belly * 30.) * w;
#endif
#ifdef LEG
  vec2 k = vec2(clamp((q.y - 890.) / -110., 0., 1.), 0.);
  q.y += toes.x * 26. * k.x * k.x;
  q.x += (q.x - pivot.x) * toes.y * .16 * k.x;
  z += toes.x * 20. * k.x;
#endif
  vec3 v = vec3(q.x - pivot.x, pivot.y - q.y, z - pivot.z);
#ifdef LIMB
  // Lengthen each bone, then bend softly at the elbow and the wrist, as arm.ts
  // does. The paw keeps its shape.
  vec2 across = vec2(-axis.y, axis.x);
  float s = dot(v.xy, axis.xy), off = dot(v.xy, across) * stretch.x, e = ELBOW * axis.z;
#ifdef FLIP
  off = 2. * bow * clamp((axis.z - s) / (axis.z - e), 0., 1.6) - off;
#endif
  // The round end of each piece, past the elbow, stretches with its own bone.
  float bone = s < e ? reach.x : reach.y;
  if (cut > .5) {
#ifdef FORE
    bone = reach.y;
#else
    bone = reach.x;
#endif
  }
  s = e * reach.x + min(s - e, axis.z - e) * bone + max(0., s - axis.z) * (1. + (bone - 1.) * .3);
#ifdef SOLID
  // All of a piece, so the elbow takes up the whole bend.
  float elbowed = curl + hinge;
#else
  float elbowed = curl;
#endif
  vec2 mid = vec2(min(s, marks.x), 0.);
  float a = 0., left = s - mid.x, k = 0.;
  if (left > 0.) {
    if (s < marks.y) k = elbowed / (marks.y - marks.x);
    else if (s > marks.z && s < marks.w) k = wrist / (marks.w - marks.z);
    arc(mid, a, left, marks.y - marks.x, elbowed);
    arc(mid, a, left, marks.z - marks.y, 0.);
    arc(mid, a, left, marks.w - marks.z, wrist);
    mid += left * vec2(cos(a), sin(a));
  }
  if (off * k > .8) off = .8 / k;
  mid += off * vec2(-sin(a), cos(a));
#ifdef FORE
  // Beyond what is soft, the forearm turns about the elbow.
  mid = joint + spin(mid - joint, hinge);
  a += hinge;
#endif
  bent = a;
  v.xy = mid.x * axis.xy + mid.y * across;
#elif defined(STEP)
  v = stood(v);
#else
  v.xy *= stretch;
#endif
  float c = cos(turn.x), t = sin(turn.x);
  v.yz = vec2(c * v.y - t * v.z, t * v.y + c * v.z);
  c = cos(turn.y); t = sin(turn.y);
  v.xz = vec2(c * v.x + t * v.z, c * v.z - t * v.x);
  v.xy = spin(v.xy, turn.z);
  v += vec3(pivot.x - 512., 891. - pivot.y, pivot.z - inset) + move;
#ifdef BAG
  if (woolly > 5.5) {
    // The end of the strap: from the bag to him, slack when they are close.
    float t = clamp(-position.y / 40., 0., 1.), far = distance(v, tie);
    vec2 way = (tie.xy - v.xy) / max(1., length(tie.xy - v.xy));
    v = mix(v, tie, t);
    v.y -= 4. * t * (1. - t) * clamp(.4 * (50. - far), 0., 14.);
    v += vec3(position.x * vec2(-way.y, way.x), position.z);
  }
#endif
  v.xz = whirled(v.xz);
  return v + vec3(0., 0., inset);
}
// Follows place(), which works out how far the limb is bent there.
vec3 aim(vec3 n) {
#ifdef LIMB
#ifdef FLIP
  vec2 across = vec2(-axis.y, axis.x);
  n.xy -= 2. * dot(n.xy, across) * across;
#endif
  n.xy = spin(n.xy, bent);
#endif
#ifdef STEP
  n = normalize(trodden(n, tread.y * planted));
#endif
  float c = cos(turn.x), t = sin(turn.x);
  n.yz = vec2(c * n.y - t * n.z, t * n.y + c * n.z);
  c = cos(turn.y); t = sin(turn.y);
  n.xz = vec2(c * n.x + t * n.z, c * n.z - t * n.x);
  n.xy = spin(n.xy, turn.z);
  n.xz = whirled(n.xz);
  return n;
}
vec3 face(vec2 slope) { return aim(normalize(vec3(-slope, 1.))); }`;

// The same bend as it was a frame ago, to know how far each point has moved since.
const bends =
  "pivot move turn stretch brow puff ears drop chewX cheek hat tilt crown brim flap sag note tie sway breath belly jiggle axis curl reach joint marks wrist hinge bow cut toes heel hip tread facing inset".split(
    " ",
  );
const placed =
  place +
  "\nuniform mat4 wasView;" +
  motionVertex +
  place
    .slice(0, place.indexOf("// Follows place()"))
    .replace(/vec2 spin.*\n/, "")
    .replace("vec3 place(", "vec3 wasPlace(")
    .replace(new RegExp(`\\b(${bends.join("|")}|arc|coil|bent|whirled|planted|trodden|stood)\\b`, "g"), "was_$1");

// An arm is drawn as two pieces that overlap in a round elbow, so the forearm
// can pass in front of his face while the upper arm stays behind his cheek.
const joint = /* glsl */ `
uniform vec2 elbow;
float kept(vec2 p) {
  vec2 v = vec2(p.x - elbow.x, elbow.y - p.y);
  float s = dot(v, axis.xy), off = dot(v, vec2(-axis.y, axis.x));
#ifdef FORE
  s = -s;
#endif
  return 1. - cut * smoothstep(44., 58., length(vec2(max(0., s), .7 * off * smoothstep(-4., 14., s))));
}`;

// What the rounded shapes wear where there is no drawing: the plain coat, laid
// on from the nearest side so it never stretches, and the strap across his back.
const coat = /* glsl */ `
uniform sampler2D wool;
vec3 woollen(vec3 q, vec3 n, float blur) {
  vec3 w = pow(abs(n), vec3(4.));
  w /= w.x + w.y + w.z;
  vec3 c = textureLod(wool, vec2(q.z + 190., -q.y) / 512., blur).rgb * w.x;
  c += textureLod(wool, vec2(q.x, -q.y) / 512., blur).rgb * w.z;
  c += textureLod(wool, vec2(q.x, -q.z) / 512., blur).rgb * w.y;
  return c * vec3(1.03, 1.03, .985);
}
#ifdef HEAD
// Keeps the drawn horns off the top of his head, now that they stand apart from it.
float horned(vec2 p, float skull) { return 1. - skull * smoothstep(98., 122., abs(p.x - 520.)) * (1. - smoothstep(352., 386., p.y)); }
#endif
#ifdef STEP
// Nobody drew his legs from the front, so they are plain coat all round, darker under his tummy
// and down by the rug. While he sits down they come out from under him: hem is where they start.
uniform vec3 hem;
float drawn(vec3 n) { return 0.; }
vec3 sheltered(vec3 c, vec3 at) {
  float below = hem.x + 26. - at.y;
  return c * mix(vec3(.34, .24, .42), vec3(1.), max(1. - hem.z, smoothstep(-6., 34., at.y)))
    * mix(vec3(1.), vec3(.42, .33, .5), hem.z * (1. - smoothstep(0., 62., below)));
}
float emerged(vec3 at) { return 1. - smoothstep(-14., 14., at.y - hem.y - 34. * pow(abs(at.x) / 200., 4.)); }
#elif defined(HEAD) || defined(BODY)
float drawn(vec3 n) { return smoothstep(.28, .62, n.z); }
#else
float drawn(vec3 n) { return smoothstep(.10, .42, n.z); }
#endif
#ifdef BODY
float strapped(vec3 q) { return (q.y - 566. - (690. - q.x) * .37) * .938; }
#endif`;

const layerVertex = /* glsl */ `
#ifdef SOLID
attribute vec2 skin;
attribute float woolly;
varying vec3 model, bare;
varying float plain;
#else
attribute vec3 bulge;
#endif
varying vec2 art;
varying vec3 normalW, at;
#ifdef HAT
uniform vec3 middle;
varying float buried;
#endif
${placed}
void main() {
#ifdef SOLID
  art = skin;
  model = position;
  bare = normal;
  plain = woolly;
  at = place(position.xy, position.z);
#ifdef LOOSE
  // Cloth bends every which way: see where two steps along it lead.
  vec3 one = normalize(cross(normal, abs(normal.x) < .8 ? vec3(1., 0., 0.) : vec3(0., 1., 0.))), two = cross(normal, one);
  normalW = cross(
    place(position.xy + .5 * vec2(one.x, -one.y), position.z + .5 * one.z) - at,
    place(position.xy + .5 * vec2(two.x, -two.y), position.z + .5 * two.z) - at);
  normalW = dot(normalW, normalW) > 1e-6 ? normalize(normalW) : vec3(0., 0., 1.);
#ifdef HAT
  // In front of him nothing hides what is behind his head, so work out what that is.
  vec2 round = (vec2(at.x - middle.x, at.y - middle.y)) / vec2(204., 168.);
  buried = 160. * sqrt(max(0., 1. - dot(round, round))) - 30. - at.z + middle.z - 900. * max(0., dot(round, round) - .97);
#endif
#else
  normalW = aim(normal);
#endif
#else
  art = position.xy;
  at = place(position.xy, bulge.x);
  normalW = face(bulge.yz);
#endif
  nowAt = projectionMatrix * modelViewMatrix * vec4(at, 1.);
#ifdef SOLID
  wasAt = projectionMatrix * wasView * vec4(wasPlace(position.xy, position.z), 1.);
#else
  wasAt = projectionMatrix * wasView * vec4(wasPlace(position.xy, bulge.x), 1.);
#endif
  gl_Position = nowAt;
}`;

const layerFragment = /* glsl */ `
uniform sampler2D colour, shape, aux, surface;
uniform vec2 sheet;
uniform vec4 box, frame;
uniform float time, gust, fade, shown;
${motionFragment}
varying vec2 art;
varying vec3 normalW, at;
#ifdef HAT
varying float buried;
#endif
#ifdef BAG
uniform vec2 flap;
#endif
#ifdef PALM
uniform vec4 palmBox, palmFrame;
uniform float palm, cut;
uniform vec3 axis;
${joint}
#endif
#ifdef SOLID
varying vec3 model, bare;
varying float plain;
${coat}
#endif
${pbr}
vec2 spot(vec4 b, vec4 f, vec2 p) { return (b.xy + clamp(p - f.xy, vec2(-4.), b.zw + 4.)) / sheet; }
vec3 paint(vec4 b, vec4 f, vec2 p) { vec2 uv = spot(b, f, p); return texture2D(colour, vec2(uv.x, 1. - uv.y)).rgb; }
float cover(vec4 b, vec4 f, vec2 p) { vec2 uv = spot(b, f, p); return texture2D(shape, vec2(uv.x, 1. - uv.y)).r; }
#ifdef HEAD
uniform vec4 smileBox, openBox, chewBox, oohBox, patchFrame;
uniform float jaw, wide, smile, chewing, ooh, scrunch, joy, pupil, hatGap;
uniform vec2 lids, gaze, low;
// How much of this pixel is bare eyeball, and which way that faces.
float globe = 0.;
vec3 globeN = vec3(0., 0., 1.);
float glint(vec2 p, vec2 c, float r) { return 1. - smoothstep(r * .55, r, length(p - c)); }
vec3 eyeball(vec2 e, float side) {
  float r = length(e);
  vec3 white = mix(vec3(.80, .76, .84), vec3(.40, .33, .50), smoothstep(.62, 1.02, r));
  vec2 look = vec2(-side * .085, .07) + gaze * vec2(.21, .17);
  vec2 i = (e - look) / vec2(1. - .10 * abs(gaze.x), 1. - .07 * abs(gaze.y));
  float d = length(i);
  float a = atan(i.y, i.x);
  float fibre = .5 + .5 * sin(a * 23. + 2.2 * sin(a * 7.));
  vec3 iris = mix(vec3(.045, .018, .040), vec3(.135, .052, .098), smoothstep(.55, .80, d)) * (.84 + .26 * fibre);
  iris += vec3(.40, .17, .16) * smoothstep(.0, .8, i.y) * smoothstep(.45, .78, d) * .5;
  iris *= 1. - .78 * smoothstep(.78, .885, d);
  float hole = .555 + .17 * pupil;
  iris = mix(vec3(.0035, .003, .007), iris, smoothstep(hole - .05, hole + .09, d));
  vec3 c = mix(iris, white, smoothstep(.868, .915, d));
  // The moonlit window above, the warm rug below.
  c += vec3(.045, .075, .17) * smoothstep(.62, .1, length((e - vec2(-.06, -.30) - look * .4) / vec2(1., .66))) * step(d, .89);
  c += vec3(.10, .045, .03) * smoothstep(.40, .0, abs(length(e - look * .3) - .56)) * smoothstep(.15, .7, e.y) * step(d, .88);
  vec2 g = e - look * .45;
  c = mix(c, vec3(1., .985, .95), glint(g, vec2(-.27, -.36), .215));
  c = mix(c, vec3(.92, .95, 1.), .82 * glint(g, vec2(.30, .27), .105));
  c = mix(c, vec3(.95, .97, 1.), .55 * glint(g, vec2(-.02, -.50), .07));
  return c;
}
vec3 eye(vec3 skin, vec2 p, vec2 c, float side, float shut, float lift) {
  vec2 q = p - c;
  if (abs(q.x) > 64. || abs(q.y) > 58.) return skin;
  float aa = max(fwidth(p.y), .7);
  // Lid rim and socket from the open face, melting into the sleeping one.
  float around = 1. - smoothstep(.72, 1.08, length(q / vec2(47., 43.)));
  skin = mix(skin, paint(openBox, patchFrame, p), around * (1. - smoothstep(.30, .92, shut)));
  float x = clamp(q.x / 29., -1., 1.), r = length(q);
  float dome = sqrt(max(0., 900. - q.x * q.x));
  float arch = -sqrt(max(0., 756. - q.x * q.x));
  float rest = 17.2 - 4.6 * x * x - side * 1.2 * x;
  float lash = mix(rest, 4. + 9. * x * x, joy);
  float edge = mix(arch, lash, clamp(shut, 0., 1.));
  float cheekUp = mix(-arch, 9. + 8. * x * x, clamp(lift, 0., 1.));
  cheekUp = mix(cheekUp, lash - .5, smoothstep(.35, 1., joy * shut));
  float ball = (1. - smoothstep(27.4 - aa, 27.4 + aa * .4, r));
  float shown = ball * smoothstep(edge - aa * .5, edge + aa * .5, q.y);
  vec3 col = eyeball(q / 27.5, side);
  // Contact shadow from the lid and lashes above, and a wet line below.
  col *= 1. - .62 * exp(-max(0., q.y - edge) / 6.5);
  col *= 1. - .30 * exp(-max(0., cheekUp - q.y) / 3.5);
  skin = mix(skin, col, shown);
  globe = shown;
  globeN = normalize(vec3(q.x, -q.y, sqrt(max(45., 900. - r * r))));
  float inside = 1. - smoothstep(29.4 - aa, 29.4 + aa, r);
  // Upper lid: the sleeping lid slides down, keeping its crease and lashes.
  float closing = smoothstep(.02, .16, shut);
  float span = max(1.5, edge + dome);
  float slide = mix(-dome, rest, clamp((q.y + dome) / span, 0., 1.));
  vec3 lid = paint(box, frame, c + vec2(q.x, slide));
  float shutHere = inside * closing * (1. - smoothstep(edge - aa, edge + aa * .3, q.y));
  skin = mix(skin, lid, shutHere);
  globe *= 1. - shutHere;
  float below = q.y - edge, lashes = 0.;
  if (below > -3. && below < 15.) {
    vec3 hair = paint(box, frame, c + vec2(q.x, rest + below));
    float dark = 1. - smoothstep(.010, .16, dot(hair, vec3(.34, .4, .26)));
    float reach = 1. - smoothstep(38., 46., abs(q.x));
    lashes = dark * reach * smoothstep(.06, .3, shut) * (1. - smoothstep(10., 15., below));
    skin = mix(skin, hair * .7, lashes);
    globe *= 1. - lashes;
  }
  // Lower lid rides up with the cheek.
  float risen = smoothstep(cheekUp - aa, cheekUp + aa, q.y) * inside * smoothstep(.04, .2, max(lift, joy * shut));
  float fill = clamp((q.y - cheekUp) / max(3., dome - cheekUp), 0., 1.);
  vec3 bag = mix(paint(box, frame, c + vec2(q.x * .7, 6. + 5. * fill)), paint(box, frame, c + vec2(q.x * .8, 27. + 4. * fill)), smoothstep(.1, 1., fill));
  bag *= 1. - .3 * exp(-max(0., q.y - cheekUp) / 1.5);
  risen *= smoothstep(edge - aa, edge + aa, q.y) * (1. - lashes);
  globe *= 1. - risen;
  return mix(skin, bag, risen);
}
#endif
#ifdef BODY
uniform vec4 armA, armB;
uniform vec3 chin;
uniform float seated;
float near(vec2 p, vec4 s) {
  vec2 d = s.zw - s.xy, k = p - s.xy;
  return length(k - d * clamp(dot(k, d) / dot(d, d), 0., 1.));
}
#endif
void main() {
  vec2 p = art;
  vec2 rel = spot(box, frame, p);
  vec3 extra = texture2D(aux, vec2(rel.x, 1. - rel.y)).rgb;
  vec4 relief = texture2D(surface, vec2(rel.x, 1. - rel.y));
  p += (extra.b - .5) * extra.r * gust * vec2(2.6, 1.5) * sin(time * 2.7 + art.y * .035 + art.x * .021);
  vec3 c = paint(box, frame, p);
  float a = cover(box, frame, p);
#if defined(PALM) && defined(SOLID)
  c = mix(c, paint(palmBox, palmFrame, p), palm);
#elif defined(PALM)
  float a2 = cover(palmBox, palmFrame, p);
  // Half way round, the paw is as big as both drawings, never see-through.
  a *= 1. - smoothstep(.55, .95, palm);
  a2 *= smoothstep(.05, .45, palm);
  c = mix(c * a, paint(palmBox, palmFrame, p) * a2, palm) / max(.004, mix(a, a2, palm));
  a = max(a, a2) * kept(art);
  vec2 other = spot(palmBox, palmFrame, p);
  other.y = 1. - other.y;
  relief = mix(relief, texture2D(surface, other), palm);
  extra.r = mix(extra.r, texture2D(aux, other).r, palm);
#endif
  float gloss = 0., flatten = 0.;
#ifdef HEAD
  p = art;
  float scr = scrunch * (1. - smoothstep(.62, 1.05, length((p - vec2(514., 430.)) / vec2(150., 62.))));
  c = eye(c, p, vec2(430., 440.), -1., lids.x, low.x);
  c = eye(c, p, vec2(599., 441.), 1., lids.y, low.y);
  // The relief is that of his sleeping face, so it gives way wherever another is painted on.
  flatten = max(max(globe, scr), smoothstep(1.1, .7, min(length(p - vec2(430., 440.)), length(p - vec2(599., 441.))) / 44.) * (1. - min(lids.x, lids.y)));
  c = mix(c, paint(chewBox, patchFrame, p), scr);
  float cheeks = chewing * (1. - smoothstep(.60, 1.02, length((p - vec2(514., 520.)) / vec2(172., 78.))));
  // One mouth at a time: an "ooh" closes as his jaw opens, or they would show as two holes.
  float pout = ooh * (1. - smoothstep(.03, .2, jaw));
  float quiet = 1. - max(smoothstep(.02, .09, jaw), smoothstep(.06, .24, pout));
  float bow = (p.x - 516.) / 72.;
  vec2 lip = vec2(516. + (p.x - 516.) / (mix(.78, 1.06, smile) * mix(1., .5, smoothstep(0., .24, pout))), p.y + (smile - .6) * 9. * (bow * bow - .35));
  float smiling = cover(smileBox, patchFrame, lip) * quiet * (1. - smoothstep(.1, .5, chewing));
  c = mix(c, paint(smileBox, patchFrame, lip), smiling);
  c = mix(c, paint(chewBox, patchFrame, p), cheeks);
  flatten = max(flatten, max(smiling, cheeks));
  if (jaw > .03) {
    // Barely open, it starts from where his smile was.
    float top = mix(503., 489., smoothstep(.03, .5, jaw));
    float gape = max(jaw, .06), sag = 12. * bow * bow * (1. - min(1., gape));
    vec2 m = vec2(514. + (p.x - 514.) / (wide * mix(.6, 1., smoothstep(0., .55, jaw))), 489. + (p.y - top + sag) / gape);
    float inside = cover(openBox, patchFrame, m) * smoothstep(.03, .12, jaw);
    vec3 maw = paint(openBox, patchFrame, m) * mix(.62, 1., smoothstep(.1, .7, jaw));
    // A soft lower lip keeps small openings from looking like a slot.
    c *= 1. - .28 * (1. - smoothstep(0., 11., abs(m.y - 566.) * gape)) * (1. - smoothstep(.6, 1., abs(m.x - 514.) / 95.)) * (1. - inside);
    c = mix(c, maw, inside);
    gloss = inside;
  }
  if (pout > .02) {
    // His lips part before they round, so a small one is a soft, shallow gap and not a tiny hole.
    vec2 gap = vec2(mix(.72, 1., smoothstep(0., .7, pout)), mix(.06, 1., smoothstep(0., .8, pout)) + max(0., pout - 1.));
    vec2 mid = vec2(514., mix(509., 520., clamp(pout, 0., 1.)));
    vec2 m = (p - mid) / gap;
    // The painted one has fangs and a tongue, which only look right near full size.
    float drawnOoh = smoothstep(.5, .75, pout);
    vec2 q = m / vec2(29., 24.);
    float r = length(q), soft = clamp(1.5 / (24. * gap.y), .06, .5);
    vec3 maw = mix(vec3(.035, .012, .02), vec3(.26, .09, .11), smoothstep(-.1, .9, q.y));
    // A little shade around it, where his lips turn in.
    c *= 1. - .3 * (1. - drawnOoh) * smoothstep(.02, .14, pout) * (1. - smoothstep(0., 7., (r - 1.) * 24. * gap.y));
    float painted = cover(oohBox, patchFrame, vec2(514., 520.) + m);
    float inside = mix(1. - smoothstep(1. - soft, 1. + soft, r), painted, drawnOoh) * smoothstep(.02, .1, pout);
    c = mix(c, mix(maw, paint(oohBox, patchFrame, vec2(514., 520.) + m), drawnOoh), inside);
    gloss = max(gloss, inside);
  }
  vec2 brimAt = vec2(576., 316.);
  vec2 b = p - brimAt; b = vec2(b.x * .97 + b.y * .24, b.y * .97 - b.x * .24);
  c *= 1. - (.46 / (1. + hatGap * .12)) * exp(-pow(max(0., abs(b.y - 5. - hatGap * .4) - 3.) / (11. + hatGap * .5), 2.)) * (1. - smoothstep(80., 118., abs(b.x)));
#endif
  float vol = extra.g, edge = 1. - smoothstep(.45, .98, vol);
  vec3 n = normalize(normalW);
#ifdef SOLID
  vec3 m = normalize(bare);
#ifdef HEAD
  a *= horned(art, plain);
#endif
  float fur = mix(smoothstep(.25, .7, extra.r), 1., plain) * (1. - drawn(m) * smoothstep(.3, .8, a));
#ifdef LOOSE
  fur = 0.;
#endif
  vec2 lod = max(abs(dFdx(model.xy)), abs(dFdy(model.xy))) + max(abs(dFdx(model.z)), abs(dFdy(model.z)));
  vec3 hide = woollen(model, m, log2(max(1., max(lod.x, lod.y) * .8)));
#ifdef BODY
  float off = strapped(model), sx = 530. + 100. * sin(model.x * .012), k2 = (sx - 470.) / 170.;
  hide *= 1. - .34 * (1. - smoothstep(8., 26., abs(off - 5.)));
  hide = mix(hide, paint(box, frame, vec2(sx, 671. - (sx - 470.) * .42 - 11. * k2 * k2 + off * .8)), 1. - smoothstep(9.5, 11.5, abs(off)));
#endif
  c = mix(c, hide, fur);
  gloss *= 1. - fur;
#ifdef HEAD
  globe *= 1. - fur;
#endif
  a = 1.;
#ifdef LOOSE
  // Dark inside, and the lining of the flap has never seen the sun.
  if (plain > 5.5) c = mix(vec3(.21, .165, .11), vec3(.31, .25, .17), smoothstep(8.5, 6.5, abs(model.x)));
  else if (plain > 4.) c = vec3(.80, .74, .60) * (1. - .3 * smoothstep(.25, .1, abs(fract(model.y / 7.) - .5)));
  else c *= plain > 1.5 ? mix(vec3(1.), vec3(.68, .6, .55), plain - 2.) : mix(vec3(1.), vec3(.4, .33, .33), plain);
#endif
#ifdef BAG
  if (plain < .5 && model.z > 0.) {
    // The flap shades what is just below it, for as long as it is shut.
    float w = clamp(model.x / ${(BAG.wide / 2).toFixed(1)}, -1., 1.), below = model.y + ${BAG.top.toFixed(1)} - 54. * (.36 + .64 * sqrt(1. - .86 * w * w));
    c *= 1. - .6 * exp(-max(0., below) / 6.) * (1. - smoothstep(0., .7, flap.x));
  }
  if (plain > 5.5) a = 1. - smoothstep(33., 40., -model.y);
#endif
#if defined(HAT) && defined(FRONT)
  a = 1. - smoothstep(0., 16., buried);
#endif
#ifdef STEP
  a = emerged(at);
  c = sheltered(c, at);
#endif
  // Tucked-in undersides see less of the room, and the outline catches the light.
  float under = smoothstep(-1., -.1, n.y);
#ifdef STEP
  // His soles catch the lamp when he puts his feet up.
  under = max(under, mix(2.3, 1., fur) * (1. - hem.z));
#endif
  c *= mix(.62, 1., under);
  edge = 1. - smoothstep(.10, .55, abs(n.z));
#endif
#ifdef BODY
  // Head, arms and seat all shade the coat beneath them as they move.
  vec2 k = (at.xy - chin.xy) / vec2(188., 74. + chin.z);
  float ao = 1. - .62 * (1. - smoothstep(.55, 1.18, length(k)));
#ifndef SOLID
  ao *= 1. - .40 * (1. - smoothstep(34., 84., near(at.xy, armA)));
  ao *= 1. - .40 * (1. - smoothstep(34., 84., near(at.xy, armB)));
#endif
  ao *= 1. - .86 * seated * (1. - smoothstep(-4., 118., 891. - art.y)) * (1. - .35 * smoothstep(110., 200., abs(art.x - 512.)));
  c *= mix(vec3(.10, .055, .16), vec3(1.), ao);
#endif
#ifdef LEG
  c *= mix(vec3(.24, .15, .32), vec3(1.), smoothstep(-4., 40., 893. - art.y));
#endif
  // Lean the normal the way the paint's relief runs, however the sheet is bent or turned here.
  vec2 slope = (relief.xy * 2. - 1.) * (1. - max(flatten, gloss));
  vec2 dx = dFdx(art), dy = dFdy(art);
  slope = vec2(slope.x * dx.x - slope.y * dx.y, slope.x * dy.x - slope.y * dy.y);
  float fuzz = extra.r, rough = .6;
#ifdef SOLID
  // Round the side the art runs edge on, and where the plain coat covers it there is no art at all.
  slope *= (1. - fur) / max(1e-4, max(length(dx), length(dy)));
  relief = mix(relief, vec4(.5, .5, .62, 1.), fur);
  fuzz = mix(fuzz, 1., fur);
#ifdef LOOSE
  // Most of the relief is the shape it was drawn in, and that shape is real here.
#ifdef HAT
  slope *= .3;
#else
  slope *= .08;
#endif
  relief.zw = mix(relief.zw, vec2(.62, 1.), .85);
#endif
  // Light soaks through a deep coat, so no side of him that we can see goes black.
  n = normalize(n + vec3(0., 0., .6 * fuzz));
#else
  slope /= max(1e-4, length(dx));
#endif
#ifdef BAG
  rough = .46;
#endif
#ifdef HAT
  fuzz = max(fuzz, .4);
  rough = .8;
#endif
  n = normalize(n - vec3(slope * mix(.85, .55, fuzz), 0.));
  rough = mix(clamp(rough + (relief.z - .62) * .7, .2, 1.), .86, fuzz);
  float open = mix(1., relief.w, .55 * (1. - max(flatten, gloss)));
  // Wet: the inside of his mouth, and his eyes.
  rough = mix(rough, .24, gloss);
  fuzz *= 1. - gloss;
#ifdef HEAD
  n = normalize(mix(n, globeN, globe));
  rough = mix(rough, .07, globe);
  fuzz *= 1. - globe;
  edge *= 1. - globe;
  // The glints painted in his eyes are reflections of lights, so they shine like them.
  c *= 1. + .7 * globe * smoothstep(.5, .95, min(c.r, min(c.g, c.b)));
#endif
  c = shade(c, n, rough, open, fuzz, edge * (1. - gloss));
  a = smoothstep(.05, .93, a) * fade * shown;
  if (a < .004) discard;
  gl_FragColor = vec4(c, a);
  motion = vec4(travel(), 1., a);
}`;

// Light running along a strand, as it does on hair.
const hair = /* glsl */ `
vec3 gleam(vec3 c, vec2 along, vec3 n, float s) {
  vec3 strand = normalize(vec3(normalize(along + 1e-5), .35)), halfway = normalize(KEY + vec3(0., 0., 1.));
  float lean = dot(strand, halfway);
  return (c * .8 + .05) * vec3(1.2, .95, .75) * pow(max(0., 1. - lean * lean), 18.) * max(0., dot(n, KEY)) * s * .3 * lamp;
}`;

const furVertex = /* glsl */ `
attribute vec4 root;   // art x, y, angle, length
attribute vec4 bulge;  // depth, slope x, slope y, seed
uniform sampler2D colour, shape;
uniform vec2 sheet, wind, drag;
uniform vec4 box, frame;
uniform float time, density, fineness;
varying vec4 tint;
varying float across;
#ifdef PALM
uniform vec4 palmBox, palmFrame;
uniform float palm;
#endif
${placed}
#ifdef PALM
${joint}
#endif
${pbr}
${hair}
#ifdef BODY
uniform vec4 armA, armB;
uniform vec3 chin;
uniform float seated;
float near(vec2 p, vec4 s) {
  vec2 d = s.zw - s.xy, k = p - s.xy;
  return length(k - d * clamp(dot(k, d) / dot(d, d), 0., 1.));
}
#endif
vec4 pick(vec4 b, vec4 f, vec2 p) {
  vec2 uv = (b.xy + p - f.xy) / sheet; uv.y = 1. - uv.y;
  return vec4(textureLod(colour, uv, 1.).rgb, textureLod(shape, uv, 0.).r);
}
void main() {
  float s = position.y, seed = bulge.w;
  vec2 dir = vec2(cos(root.z), sin(root.z));
#ifdef PALM
  // The coat turns the corner with the elbow.
  vec2 away = root.xy - elbow;
  float behind = dot(vec2(away.x, -away.y), axis.xy);
#ifdef FORE
  behind = -behind;
#endif
  dir = normalize(mix(dir, normalize(away + 1e-3), cut * smoothstep(.4, 1.4, abs(hinge)) * smoothstep(-30., 26., behind)));
#endif
  float len = root.w${either(" * (1. + .28 * fract(seed * 3.7))")};
  float beat = time * (1.5 + seed * .9) + root.x * .017 + root.y * .011;
  vec2 breeze = wind * (.55 + .45 * sin(beat) + .3 * sin(beat * 2.3 + seed * 6.));
  vec2 force = breeze + drag * (.7 + .6 * seed) + vec2(0., .10);
  vec2 tip = dir * len;
  vec2 p = root.xy + tip * s + force * len * s * s + vec2(-dir.y, dir.x) * (seed - .5) * len * .34 * s * s;
  vec3 v = place(p, bulge.x + 9. * s);
  vec3 moved = wasPlace(p, bulge.x + 9. * s) - v;
  vec3 ahead = place(p + (tip + 2. * force * len * s) * .06, bulge.x + 9. * s);
  vec2 along = ahead.xy - v.xy;
  vec2 side = normalize(vec2(-along.y, along.x) + 1e-5);
  float girth = (1.25 + 1.1 * fract(seed * 7.3)) * fineness * (1. - s * .82)${either(" * .86")};
  v.xy += side * position.x * girth;
  across = position.x;
  // Grown where its root is, so hairs on the outline reach out past it.
  vec4 c = vec4(pick(box, frame, root.xy + tip * .35).rgb, pick(box, frame, root.xy).a);
#ifdef PALM
  vec4 c2 = vec4(pick(palmBox, palmFrame, root.xy + tip * .35).rgb, pick(palmBox, palmFrame, root.xy).a);
  c.a *= 1. - smoothstep(.55, .95, palm);
  c2.a *= smoothstep(.05, .45, palm);
  c = vec4(mix(c.rgb * c.a, c2.rgb * c2.a, palm) / max(.004, mix(c.a, c2.a, palm)), max(c.a, c2.a));
#endif
  vec3 n = face(bulge.yz + dir * vec2(-.18, .18) * s);
  float shine = ${either(".62 + .50 * fract(seed * 13.7) + .42 * s", ".80 + .40 * fract(seed * 13.7) + .16 * s")};
  vec3 col = c.rgb * shine;
#ifdef BODY
  vec2 k = (v.xy - chin.xy) / vec2(188., 74. + chin.z);
  float ao = 1. - .62 * (1. - smoothstep(.55, 1.18, length(k)));
  ao *= 1. - .40 * (1. - smoothstep(34., 84., near(v.xy, armA)));
  ao *= 1. - .40 * (1. - smoothstep(34., 84., near(v.xy, armB)));
  ao *= 1. - .86 * seated * (1. - smoothstep(-4., 118., 891. - root.y)) * (1. - .35 * smoothstep(110., 200., abs(root.x - 512.)));
  col *= mix(vec3(.10, .055, .16), vec3(1.), ao);
#endif
#ifdef LEG
  col *= mix(vec3(.24, .15, .32), vec3(1.), smoothstep(-4., 40., 893. - root.y));
#endif
#ifdef PALM
  // No loose strands around the pads of a turned palm.
  vec2 arm = root.xy - pivot.xy;
  c.a *= 1. - palm * smoothstep(.66, .84, dot(vec2(arm.x, -arm.y), axis.xy) / axis.z);
  c.a *= kept(root.xy);
#endif
  float r = length(bulge.yz);
  // Strands shade one another towards the root, and shine along their length like hair.
  col = shade(col, n, .82, mix(${either(".5", ".72")}, 1.04, s), 1., smoothstep(.35, 1.15, r) * (.35 + .65 * s));
  col += gleam(c.rgb, along, n, s);
  float a = smoothstep(0., .22, s) * (1. - pow(s, 3.)) * (.62 + .3 * fract(seed * 5.1)) * smoothstep(.3, .8, c.a);
  tint = vec4(col, a);
  nowAt = projectionMatrix * modelViewMatrix * vec4(v, 1.);
  wasAt = projectionMatrix * wasView * vec4(v + moved, 1.);
  gl_Position = nowAt;
  if (seed > density) gl_Position = vec4(2., 2., 2., 1.);
}`;
// The coat of a rounded shape, standing up from it on every side.
const pileVertex = /* glsl */ `
attribute vec4 root;  // art x, y, depth, seed
attribute vec4 lie;   // the way it is combed, length
attribute vec3 up;
attribute vec3 skin;  // where in the art it gets its colour, plain fur behind
uniform sampler2D colour, shape, aux;
uniform vec2 sheet, drag;
uniform vec4 box, frame;
uniform float time, density, fineness, whirl;
varying vec4 tint;
varying float across;
#ifdef BODY
uniform vec3 chin;
uniform float seated;
#endif
${placed}
${pbr}
${hair}
${coat}
void main() {
  float s = position.y, seed = root.w;
  vec2 uv = (box.xy + clamp(skin.xy - frame.xy, vec2(0.), box.zw)) / sheet;
  uv.y = 1. - uv.y;
  float kind = smoothstep(.4, .8, textureLod(aux, uv, 0.).r), front = drawn(up);
  float painted = front * smoothstep(.3, .8, textureLod(shape, uv, 0.).r);
#ifdef HEAD
  painted *= horned(skin.xy, skin.z);
#endif
  float grown = mix(mix(kind, 1., skin.z), kind, painted);
  vec3 c = mix(woollen(root.xyz, up, 2.5), textureLod(colour, uv, 1.).rgb, painted);
#ifdef BODY
  grown *= mix(smoothstep(12., 17., abs(strapped(root.xyz + vec3(lie.x, -lie.y, 0.) * 9.))), 1., painted);
#endif
  // Spinning throws it outwards and leaves it trailing behind.
  vec3 trail = vec3(-root.z, 0., root.x - 512.) * whirl * .00042;
  float sideways = min(1., length(up.xz) * 1.4), ruffle = sin(time * (1.5 + seed) + root.x * .02 + root.y * .013);
  vec3 way = lie.xyz * lie.w, bend = vec3(drag.x + .06 * ruffle, -.16, 0.) + trail + up * vec3(1., 0., 1.) * sideways * min(.5, abs(whirl) * .055);
  // Hairs on his outline stand out further, some more than others, so it never looks smooth.
  vec3 n = aim(up);
  float loft = .34 + (.35 + .55 * fract(seed * 9.1)) * (1. - smoothstep(.1, .65, abs(n.z)));
  vec3 p = way * s + up * (3. + lie.w * (loft * s - .16 * s * s)) + bend * lie.w * s * s;
  vec3 q = p + (way + up * lie.w * (loft - .32 * s) + 2. * bend * lie.w * s) * .06;
  // The art's y runs down.
  p = root.xyz + p * vec3(1., -1., 1.);
  q = root.xyz + q * vec3(1., -1., 1.);
  vec3 v = place(p.xy, p.z), ahead = place(q.xy, q.z);
  n = aim(up);
  vec3 moved = wasPlace(p.xy, p.z) - v;
  vec2 along = ahead.xy - v.xy, side = normalize(vec2(-along.y, along.x) + 1e-5);
  v.xy += side * position.x * (1.25 + 1.1 * fract(seed * 7.3)) * fineness * (1. - s * .82);
  across = position.x;
  vec3 col = c * (${either(".62 + .50 * fract(seed * 13.7) + .42 * s", ".80 + .40 * fract(seed * 13.7) + .16 * s")}) * mix(.62, 1., smoothstep(-1., -.1, n.y));
#ifdef BODY
  float ao = 1. - .62 * (1. - smoothstep(.55, 1.18, length((v.xy - chin.xy) / vec2(188., 74. + chin.z))));
  ao *= 1. - .86 * seated * (1. - smoothstep(-4., 118., 891. - root.y)) * (1. - .35 * smoothstep(110., 200., abs(root.x - 512.)));
  col *= mix(vec3(.10, .055, .16), vec3(1.), ao);
#endif
#ifdef STEP
  grown *= emerged(v);
  col = sheltered(col, v);
#endif
  float rim = (1. - smoothstep(.05, .6, abs(n.z))) * (.35 + .65 * s);
  col = shade(col, normalize(n + vec3(0., 0., .6)), .82, mix(${either(".5", ".72")}, 1.04, s), 1., rim);
  col += gleam(c, along, n, s);
  tint = vec4(col, smoothstep(0., .22, s) * (1. - pow(s, 3.)) * (.62 + .3 * fract(seed * 5.1)) * smoothstep(.35, .7, grown));
  nowAt = projectionMatrix * modelViewMatrix * vec4(v, 1.);
  wasAt = projectionMatrix * wasView * vec4(v + moved, 1.);
  gl_Position = nowAt;
  // Nobody sees the far side of him.
  if (seed > density || grown < .3 || n.z < -.45) gl_Position = vec4(2., 2., 2., 1.);
}`;
const furFragment = /* glsl */ `
uniform float fade, shown;
varying vec4 tint;
varying float across;
${motionFragment}
void main() {
  float a = tint.a * fade * shown * (1. - across * across * .75);
  gl_FragColor = vec4(tint.rgb, a);
  motion = vec4(travel(), 1., a);
}`;

const slope = (f: Depth, x: number, y: number) => [(f(x + 3, y) - f(x - 3, y)) / 6, (f(x, y - 3) - f(x, y + 3)) / 6];
function sheetGeometry([x0, y0, x1, y1]: number[], depth: Depth, step: number) {
  const nx = Math.ceil((x1 - x0) / step),
    ny = Math.ceil((y1 - y0) / step);
  const position: number[] = [],
    bulge: number[] = [],
    index: number[] = [];
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      const x = x0 + ((x1 - x0) * i) / nx,
        y = y0 + ((y1 - y0) * j) / ny;
      position.push(x, y, 0);
      bulge.push(depth(x, y), ...slope(depth, x, y));
      const a = j * (nx + 1) + i;
      if (i && j) index.push(a - nx - 2, a - 1, a, a, a - nx - 1, a - nx - 2);
    }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  g.setAttribute("bulge", new T.Float32BufferAttribute(bulge, 3));
  g.setIndex(index);
  return g;
}
const blade = (() => {
  const position: number[] = [],
    index: number[] = [],
    steps = 5;
  for (let i = 0; i <= steps; i++) {
    position.push(-1, i / steps, 0, 1, i / steps, 0);
    const a = i * 2;
    if (i) index.push(a - 2, a - 1, a, a, a - 1, a + 1);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  g.setIndex(index);
  return g;
})();
function furGeometry(strands: Uint16Array, depth: Depth) {
  const g = new T.InstancedBufferGeometry(),
    n = strands.length / 5;
  const root = new Float32Array(n * 4),
    bulge = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const [x, y, angle, length, seed] = strands.subarray(i * 5, i * 5 + 5);
    const ax = x / 32,
      ay = y / 32;
    root.set([ax, ay, (angle / 65535) * Math.PI * 2, length / 512], i * 4);
    bulge.set([depth(ax, ay), ...slope(depth, ax, ay), seed / 65536], i * 4);
  }
  g.setAttribute("position", blade.getAttribute("position"));
  g.setIndex(blade.getIndex());
  g.setAttribute("root", new T.InstancedBufferAttribute(root, 4));
  g.setAttribute("bulge", new T.InstancedBufferAttribute(bulge, 4));
  g.instanceCount = n;
  return g;
}

const v2 = (x = 0, y = 0) => ({ value: new T.Vector2(x, y) }),
  v3 = (x = 0, y = 0, z = 0) => ({ value: new T.Vector3(x, y, z) }),
  v4 = (a: number[]) => ({ value: new T.Vector4(a[0], a[1], a[2], a[3]) }),
  f1 = (x = 0) => ({ value: x });
const picture = () => ({ value: null as T.Texture | null });
const bone = (x: number, y: number, z = 0) => ({
  pivot: v3(x, y, z),
  move: v3(),
  turn: v3(),
  stretch: v2(1, 1),
});
const where = (name: Layer) => ({
  box: v4(data.layers[name].at),
  frame: v4([...data.layers[name].from.slice(0, 2), 0, 0]),
});

export function makeRig() {
  const group = new T.Group();
  group.scale.setScalar(100 / 670);
  group.position.z = -24;
  group.visible = false;
  const layers = new T.Group(),
    rounded = new T.Group(),
    // His standing legs are always the rounded ones, so his feet never change under him.
    standing = new T.Group();
  rounded.visible = standing.visible = false;
  group.add(layers, rounded, standing);
  const shared = {
    colour: picture(),
    shape: picture(),
    aux: picture(),
    /** Normals, roughness and crevices, worked out from the paint (see surface.ts). */
    surface: picture(),
    sheet: v2(data.size[0], data.size[1]),
    time: f1(),
    gust: f1(0.5),
    wind: v2(),
    density: f1(1),
    fineness: f1(1),
    facing: v2(1, 0),
    whirl: f1(),
    wool: picture(),
    wasView: { value: new T.Matrix4() },
    ...sceneLight,
  };
  // What each bend was a frame ago. Layers that share a bend share its past.
  const past = new Map<T.IUniform, T.IUniform>();
  const copy = (value: unknown) => (typeof value === "number" ? value : (value as T.Vector3).clone());
  const before = (all: Record<string, T.IUniform>) =>
    Object.fromEntries(
      bends
        .filter((name) => all[name])
        .map((name) => {
          const now = all[name];
          if (!past.has(now)) past.set(now, { value: copy(now.value) });
          return ["was_" + name, past.get(now)!];
        }),
    );
  const layered = f1(1),
    solid = f1();
  const head = {
    ...bone(514, 578, 26),
    brow: v3(),
    puff: v2(),
    ears: v2(),
    drop: f1(),
    chewX: f1(),
    cheek: f1(),
    drag: v2(),
  };
  const face = {
    ...head,
    jaw: f1(),
    wide: f1(1),
    smile: f1(0.6),
    chewing: f1(),
    ooh: f1(),
    scrunch: f1(),
    joy: f1(),
    pupil: f1(0.5),
    lids: v2(1, 1),
    low: v2(),
    gaze: v2(),
    hatGap: f1(),
    patchFrame: v4([...data.layers.open.from.slice(0, 2), 0, 0]),
    ...Object.fromEntries((["smile", "open", "chew", "ooh"] as const).map((k) => [k + "Box", v4(data.layers[k].at)])),
  };
  const body = {
    ...bone(512, 891),
    sway: f1(),
    breath: f1(),
    belly: f1(),
    jiggle: v2(),
    drag: v2(),
    armA: v4([0, 0, 1, 1]),
    armB: v4([0, 0, 1, 1]),
    chin: v3(0, 330, 0),
    seated: f1(1),
  };
  // The elbow as drawn, on the sheet.
  const elbow = (i: number): [number, number] => {
    const [ax, ay, length] = REST[i],
      s = length * ELBOW;
    return [SHOULDER[i][0] + ax * s - ay * BOW[i], SHOULDER[i][1] - ay * s - ax * BOW[i]];
  };
  const limb = (i: number, cut = 0) => ({
    ...bone(SHOULDER[i][0], SHOULDER[i][1], 40),
    axis: v3(REST[i][0], REST[i][1], REST[i][2]),
    reach: v2(1, 1),
    joint: v2(),
    marks: v4(marks(i, 1, 1)),
    curl: f1(),
    wrist: f1(),
    bow: f1(BOW[i]),
    hinge: f1(),
    palm: f1(),
    palmBox: v4(data.layers[i ? "palmR" : "palmL"].at),
    palmFrame: v4([...data.layers[i ? "palmR" : "palmL"].from.slice(0, 2), 0, 0]),
    drag: v2(),
    fade: f1(1),
    elbow: v2(...elbow(i)),
    cut: f1(cut),
  });
  // Both pieces of an arm share every number, so they can never come apart.
  const arms = [limb(0, 1), limb(1, 1)],
    // The same forearm turned over, thumb up, for when it is folded across him.
    // It fades in over the other, which then goes.
    over = arms.map((arm) => ({ ...arm, fade: f1() })),
    under = arms.map((arm) => ({ ...arm, fade: f1(1) }));
  const stand = () => ({ ...bone(512, 891), heel: v3(), hip: v3(), tread: v3(), hem: v3(), drag: v2() });
  const stands = [stand(), stand()];
  const leg = (i: number) => ({
    ...bone(i ? 648 : 380, 891, 130),
    toes: v2(),
    drag: v2(),
    fade: f1(1),
  });
  const legs = [leg(0), leg(1)];
  const bag = { ...bone(352, 660, 96), flap: v2(), sag: v4([0, 0, 0, 0]), note: f1(), tie: v3() };
  const hat = { ...head, hat: f1(), tilt: v3(), crown: v3(), brim: v4([0, 0, 0, 0]), middle: v3() };

  const meshes: Record<string, T.Mesh[]> = {},
    coats: ((bin: Uint16Array) => void)[] = [];
  type Look = { order: number; fur?: boolean; step?: number; keep?: (x: number, y: number) => boolean };
  function add(
    name: string,
    source: keyof typeof depths,
    uniforms: Record<string, T.IUniform>,
    defines: string[],
    { order, fur = false, step = 6, keep }: Look,
  ) {
    const depth = depths[source];
    const all = {
      fade: f1(1),
      shown: layered,
      inset: f1(),
      ...shared,
      ...where(source),
      ...uniforms,
    };
    const options = {
      uniforms: { ...all, ...before(all) },
      defines: Object.fromEntries(defines.map((d) => [d, 1])),
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: T.DoubleSide,
    };
    const mesh = new T.Mesh(
      sheetGeometry(data.layers[source].from, depth, step),
      new T.ShaderMaterial({
        ...options,
        vertexShader: layerVertex,
        fragmentShader: layerFragment,
      }),
    );
    const parts: T.Mesh[] = [mesh];
    if (fur) {
      const coat = new T.Mesh(
        new T.BufferGeometry(),
        new T.ShaderMaterial({
          ...options,
          vertexShader: furVertex,
          fragmentShader: furFragment,
        }),
      );
      const [start, count] = data.fur[source as keyof typeof data.fur];
      coats.push((bin) => {
        let strands = bin.subarray(start * 5, (start + count) * 5);
        if (keep) strands = strands.filter((_, n) => keep(strands[n - (n % 5)] / 32, strands[n - (n % 5) + 1] / 32));
        coat.geometry = furGeometry(strands, depth);
      });
      parts.push(coat);
    }
    parts.forEach((m, i) => {
      m.frustumCulled = false;
      m.renderOrder = order + i * 0.4;
      layers.add(m);
    });
    meshes[name] = parts;
  }
  const paws = ["armL", "armR"] as const,
    feet = ["legL", "legR"] as const;
  add("body", "body", body, ["BODY"], { order: 12, fur: true });
  feet.forEach((name, i) => add(name, name, legs[i], ["LEG"], { order: 14, fur: true, step: 8 }));
  // Each piece only grows the strands on its own side of the elbow, and a little past it.
  const near = (i: number, side: number) => (x: number, y: number) => {
    const [ex, ey] = elbow(i);
    return side * ((x - ex) * REST[i][0] - (y - ey) * REST[i][1]) < 60;
  };
  paws.forEach((name, i) => add(name, name, arms[i], ["LIMB", "PALM"], { order: 18, fur: true, keep: near(i, 1) }));
  paws.forEach((name, i) => {
    const look = { order: 19, fur: true, keep: near(i, -1) };
    add("fore" + i, name, under[i], ["LIMB", "PALM", "FORE"], look);
    add("over" + i, name, over[i], ["LIMB", "PALM", "FORE", "FLIP"], look);
  });
  add("head", "head", face, ["HEAD"], { order: 20, fur: true, step: 5 });

  const meadow: [T.Mesh, number][] = [];
  function round(
    name: keyof typeof solids,
    source: Layer,
    uniforms: Record<string, T.IUniform>,
    defines: string[],
    fur = 0,
    into = rounded,
    order = 6,
  ) {
    const all = {
      fade: f1(1),
      ...shared,
      ...where(source),
      ...uniforms,
      shown: into === rounded ? solid : into === layers ? layered : f1(1),
      inset: f1(),
    };
    const options = {
      uniforms: { ...all, ...before(all) },
      defines: Object.fromEntries(["SOLID", ...defines].map((d) => [d, 1])),
      transparent: true,
    };
    const mesh = new T.Mesh(
      solidGeometry(solids[name]()),
      new T.ShaderMaterial({ ...options, vertexShader: layerVertex, fragmentShader: layerFragment }),
    );
    mesh.renderOrder = order;
    const parts = [mesh];
    if (fur) {
      const pile = new T.Mesh(
        new T.BufferGeometry(),
        new T.ShaderMaterial({
          ...options,
          depthWrite: false,
          side: T.DoubleSide,
          vertexShader: pileVertex,
          fragmentShader: furFragment,
        }),
      );
      pile.renderOrder = 7;
      meadow.push([pile, fur]);
      parts.push(pile);
    }
    for (const m of parts) {
      m.frustumCulled = false;
      into.add(m);
    }
    return mesh;
  }
  const own = (limb: (typeof arms)[number]) => ({ ...limb, fade: f1(1), cut: f1() });
  feet.forEach((name, i) => round(name, name, stands[i], ["STEP"], 0.045, standing));
  round("body", "body", body, ["BODY"], 0.036);
  round("armL", "armL", own(arms[0]), ["LIMB", "PALM"], 0.04);
  round("armR", "armR", own(arms[1]), ["LIMB", "PALM"], 0.04);
  round("bag", "bag", bag, ["BAG", "LOOSE"]);
  round("head", "head", face, ["HEAD"], 0.04);
  round("hat", "hat", hat, ["HAT", "LOOSE"]);
  // They have every side, so they are the same thing whichever way he faces: in front they only take
  // their turn among the layers.
  round("bag", "bag", bag, ["BAG", "LOOSE", "FRONT"], 0, layers, 16);
  round("hat", "hat", hat, ["HAT", "LOOSE", "FRONT"], 0, layers, 22);
  // Only his own shapes hide each other. Everything after him goes by drawing order again.
  // The same goes for his legs, when they come out in front of him.
  const cleared = [8, 15, 15.5, 22.5].map((order) => {
    const done = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({ transparent: true, colorWrite: false }));
    done.geometry.setAttribute("position", new T.Float32BufferAttribute(new Float32Array(9), 3));
    done.frustumCulled = false;
    done.renderOrder = order;
    done.onAfterRender = (renderer) => renderer.clearDepth();
    group.add(done);
    return done;
  });

  const loader = new T.TextureLoader();
  const textures: T.Texture[] = [];
  const texture = async (name: string, srgb = false) => {
    const t = await loader.loadAsync(asset(`/rig/${name}.webp`));
    if (srgb) t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 4;
    textures.push(t);
    return t;
  };
  const ready = Promise.all([
    texture("atlas", true),
    texture("shape"),
    texture("aux"),
    texture("wool", true),
    fetch(asset("/rig/fur.bin")).then((r) => {
      if (!r.ok) throw new Error("fur " + r.status);
      return r.arrayBuffer();
    }),
  ]).then(([colour, shape, aux, wool, fur]) => {
    shared.colour.value = colour;
    shared.shape.value = shape;
    shared.aux.value = aux;
    wool.wrapS = wool.wrapT = T.RepeatWrapping;
    shared.wool.value = wool;
    const bin = new Uint16Array(fur);
    for (const grow of coats) grow(bin);
    for (const [pile, per] of meadow) {
      const all = pile.parent!.children,
        under = all[all.indexOf(pile) - 1] as T.Mesh;
      pile.geometry = solidFur(under.geometry, blade, per);
    }
    group.visible = true;
  });

  // Where a point of the resting body has moved to, in rig units.
  function carried(x: number, y: number): [number, number] {
    const up = SEAT[1] - y,
      h = Math.min(1.2, Math.max(0, up / 330));
    const s = body.stretch.value,
      roll = body.turn.value.z;
    const px = ((x - SEAT[0]) * (1 + body.breath.value * 0.022 * h) + body.sway.value * h * h) * s.x,
      py = (up + body.breath.value * 6 * h) * s.y;
    return [
      px * Math.cos(roll) - py * Math.sin(roll) + body.move.value.x,
      px * Math.sin(roll) + py * Math.cos(roll) + body.move.value.y,
    ];
  }
  // The same for a point on his head, `z` in front of the page, before any twirl.
  function onHead(x: number, y: number, z: number): [number, number, number] {
    const { move, turn, stretch, pivot } = head;
    let a = (x - pivot.value.x) * stretch.value.x,
      b = (pivot.value.y - y) * stretch.value.y,
      c = z - pivot.value.z;
    const { x: pitch, y: yaw, z: roll } = turn.value;
    [b, c] = [b * Math.cos(pitch) - c * Math.sin(pitch), b * Math.sin(pitch) + c * Math.cos(pitch)];
    [a, c] = [a * Math.cos(yaw) + c * Math.sin(yaw), c * Math.cos(yaw) - a * Math.sin(yaw)];
    return [
      a * Math.cos(roll) - b * Math.sin(roll) + pivot.value.x - 512 + move.value.x,
      a * Math.sin(roll) + b * Math.cos(roll) + 891 - pivot.value.y + move.value.y,
      c + pivot.value.z + move.value.z,
    ];
  }
  // Turn all of him to `angle`, at `speed` radians a second.
  function whirl(angle: number, speed: number) {
    const away = Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)));
    shared.facing.value.set(Math.cos(angle), Math.sin(angle));
    shared.whirl.value = speed;
    layered.value = 1 - smooth(away, 0.14, 0.4);
    solid.value = smooth(away, 0.01, 0.12);
    layers.visible = layered.value > 0;
    rounded.visible = solid.value > 0;
  }
  /** His standing legs: out of sight, under his tummy, or out in front of him. */
  function upright(on: boolean, inFront: boolean) {
    standing.visible = on;
    cleared.forEach((done, i) => (done.visible = i > 1 || on || rounded.visible));
    standing.children.forEach((m, i) => (m.renderOrder = (inFront ? 14 : 6) + (i % 2) * 0.4));
  }
  function show(name: string, on: boolean) {
    meshes[name].forEach((m) => (m.visible = on));
  }
  function order(name: string, n: number) {
    meshes[name].forEach((m, i) => (m.renderOrder = n + i * 0.4));
  }
  /** Call once a frame has been drawn: from here on, this is how he was. */
  function settle(cam: T.Camera) {
    cam.updateMatrixWorld();
    group.updateWorldMatrix(true, false);
    for (const [now, was] of past)
      if (typeof now.value === "number") was.value = now.value;
      else was.value.copy(now.value);
    shared.wasView.value.multiplyMatrices(cam.matrixWorldInverse, group.matrixWorld);
  }
  return {
    group,
    ready,
    settle,
    textures,
    shared,
    head,
    face,
    hat,
    body,
    arms,
    over,
    under,
    stands,
    legs,
    bag,
    carried,
    onHead,
    whirl,
    upright,
    show,
    order,
  };
}
