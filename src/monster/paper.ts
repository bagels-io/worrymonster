// The note he is fed: a sheet with fibres in it, lit by the same lamp and room as he is.
import * as T from "three";
import { either } from "./look";
import { motionFragment, motionVertex, pbr, remember, sceneLight } from "./light";

export function makePaper(map: T.Texture) {
  const wasView = { value: new T.Matrix4() };
  const uniforms = {
    ...sceneLight,
    map: { value: map },
    tint: { value: new T.Color(1, 1, 1) },
    opacity: { value: 1 },
    /** 0 for a smooth sheet, 1 for one full of sharp folds. */
    creased: { value: 0 },
    wasView,
  };
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    side: T.DoubleSide,
    vertexShader: /* glsl */ `
      attribute float shade;
      attribute vec3 before;
      uniform mat4 wasView;
      varying vec2 at;
      varying vec3 facing, place;
      varying float open;
      ${motionVertex}
      void main() {
        at = uv;
        open = shade;
        facing = normalMatrix * normal;
        place = (modelViewMatrix * vec4(position, 1.)).xyz;
        nowAt = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        wasAt = projectionMatrix * wasView * vec4(before, 1.);
        gl_Position = nowAt;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map;
      uniform vec3 tint;
      uniform float opacity, creased;
      varying vec2 at;
      varying vec3 facing, place;
      varying float open;
      ${motionFragment}
      ${pbr}
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
      float fibre(vec2 p) {
        vec2 i = floor(p), f = smoothstep(0., 1., p - i);
        return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y);
      }
      void main() {
        vec4 drawn = texture2D(map, at);
        // See-through outside the torn edge, whose colour is undone from the nothing beside it.
        vec3 c = drawn.rgb / max(drawn.a, .01), n = normalize(facing) * (gl_FrontFacing ? 1. : -1.);
        // Folds are sharp: each facet of crumpled paper is flat.
        vec3 facet = normalize(cross(dFdx(place), dFdy(place)));
        n = normalize(mix(n, facet, .65 * creased) + vec3(0., 0., 1e-3));
        vec2 p = at * vec2(420., 190.);
        float here = fibre(p) + .5 * fibre(p * 2.3);
        vec2 lean = vec2(fibre(p + vec2(.6, 0.)) + .5 * fibre(p * 2.3 + vec2(1.4, 0.)), fibre(p + vec2(0., .6)) + .5 * fibre(p * 2.3 + vec2(0., 1.4))) - here;
        n = normalize(n - vec3(lean * .16, 0.));
        // Ink lies a little smoother than the paper around it.
        float ink = 1. - smoothstep(.1, .5, c.g);
        ${either(
          // Flat in his lamp's light it is as white as the page's own note, so picking it up doesn't show.
          "c *= mix(vec3(1.08, 1.38, 1.55), vec3(1.), creased);",
        )}
        c = shade(c * tint, n, .9 - .3 * ink, open, .25, 0.);
        gl_FragColor = vec4(c, opacity * drawn.a);
        motion = vec4(travel(), 0., opacity * drawn.a * .75);
      }`,
  });
  return { material, uniforms, follow: (mesh: T.Mesh) => remember(mesh, wasView) };
}
