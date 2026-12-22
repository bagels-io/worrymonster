import * as T from "three";
import { motionFragment, motionVertex, pbr, sceneLight } from "./light";

// Every loose thing in the air (hearts, notes, crumbs, dust, the butterfly)
// is one small drawing in a shared sheet, drawn together in a single pass.
const CELL = 128;
let family = "sans-serif";
type Draw = CanvasRenderingContext2D;
const path = (c: Draw, d: string, fill: string | CanvasGradient, line = "", width = 5) => {
  const p = new Path2D(d);
  if (line) {
    c.lineJoin = "round";
    c.strokeStyle = line;
    c.lineWidth = width;
    c.stroke(p);
  }
  c.fillStyle = fill;
  c.fill(p);
};
const gradient = (c: Draw, stops: string[], y0 = 20, y1 = 108) => {
  const g = c.createLinearGradient(40, y0, 88, y1);
  stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s));
  return g;
};
const radial = (c: Draw, stops: [number, string][], r = 62) => {
  const g = c.createRadialGradient(64, 64, 0, 64, 64, r);
  for (const [at, colour] of stops) g.addColorStop(at, colour);
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
};
const glint = (c: Draw, x: number, y: number, rx: number, ry: number, turn: number) => {
  c.fillStyle = "#ffffffb8";
  c.beginPath();
  c.ellipse(x, y, rx, ry, turn, 0, 7);
  c.fill();
};
const letter = (c: Draw, text: string) => {
  c.font = `700 104px ${family}`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.lineJoin = "round";
  c.strokeStyle = "#3a2b63";
  c.lineWidth = 9;
  c.strokeText(text, 64, 66);
  c.fillStyle = gradient(c, ["#fffdf2", "#dcd3ff"]);
  c.fillText(text, 64, 66);
};
const drawings: Record<string, (c: Draw) => void> = {
  heart(c) {
    path(
      c,
      "M64 108C20 78 12 54 20 37C30 17 54 20 64 40C74 20 98 17 108 37C116 54 108 78 64 108Z",
      gradient(c, ["#ffc3d2", "#ff8fb0", "#e75f8f"]),
      "#7d2f5b",
    );
    glint(c, 40, 42, 7, 12, 0.7);
  },
  star(c) {
    path(
      c,
      "M64 14L78 46L113 50L87 74L95 109L64 91L33 109L41 74L15 50L50 46Z",
      gradient(c, ["#fff6bd", "#ffd766", "#f5a93d"]),
      "#8a4a35",
    );
    glint(c, 52, 56, 5, 9, 0.8);
  },
  twinkle(c) {
    radial(c, [
      [0, "#fff3c4aa"],
      [0.3, "#ffdf8a44"],
      [1, "#ffdf8a00"],
    ]);
    path(c, "M64 6C67 48 80 61 122 64C80 67 67 80 64 122C61 80 48 67 6 64C48 61 61 48 64 6Z", "#fffbe6");
  },
  glow(c) {
    radial(c, [
      [0, "#fff6d8"],
      [0.18, "#ffeebbaa"],
      [0.5, "#ffdf9a2e"],
      [1, "#ffdf9a00"],
    ]);
  },
  note(c) {
    path(
      c,
      "M54 22C70 28 88 30 92 58C85 48 74 46 64 46V88C64 110 28 114 26 94C24 78 42 72 54 78Z",
      gradient(c, ["#fff3c0", "#ffd675", "#f2a54a"]),
      "#7a4436",
    );
  },
  notes(c) {
    path(
      c,
      "M40 26L104 16V84C104 104 72 106 72 90C72 76 86 72 94 76V42L50 49V96C50 116 18 118 18 101C18 87 32 83 40 87Z",
      gradient(c, ["#fff3c0", "#ffd675", "#f2a54a"]),
      "#7a4436",
    );
  },
  feather(c) {
    path(
      c,
      "M72 6C100 30 102 70 72 104L66 122L60 122L62 104C28 78 34 34 72 6Z",
      gradient(c, ["#ffffff", "#f1ecff", "#c9bbe8"]),
      "#8c78b4",
      3,
    );
    c.strokeStyle = "#a897cf";
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(70, 18);
    c.quadraticCurveTo(76, 66, 64, 118);
    for (let y = 30; y < 100; y += 9) {
      const w = 20 * Math.sin(((y - 14) / 92) * Math.PI);
      c.moveTo(70, y + 4);
      c.lineTo(70 - w, y - 8);
      c.moveTo(70, y + 4);
      c.lineTo(72 + w, y - 8);
    }
    c.stroke();
    // A few parted barbs.
    c.globalCompositeOperation = "destination-out";
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(30, 58);
    c.lineTo(46, 68);
    c.moveTo(104, 74);
    c.lineTo(86, 80);
    c.stroke();
  },
  wing(c) {
    path(
      c,
      "M8 66C22 10 78 -2 108 18C124 34 104 64 66 70C96 74 100 98 82 112C60 124 22 104 8 70Z",
      gradient(c, ["#fff3bd", "#ffc65e", "#ff8f5a"]),
      "#7b3d52",
      5,
    );
    c.globalAlpha = 0.75;
    path(c, "M34 56C44 30 72 18 94 28C96 44 70 58 34 60Z", "#fff6d6");
    path(c, "M34 74C56 76 80 84 74 98C62 106 40 94 34 78Z", "#ffe0ad");
  },
  insect(c) {
    c.strokeStyle = "#5c2f49";
    c.lineWidth = 4;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(62, 40);
    c.quadraticCurveTo(52, 18, 42, 16);
    c.moveTo(66, 40);
    c.quadraticCurveTo(76, 18, 86, 16);
    c.stroke();
    path(c, "M64 30C76 32 76 52 72 78C70 96 66 108 64 110C62 108 58 96 56 78C52 52 52 32 64 30Z", "#6d3a4e");
  },
  scrap(c) {
    path(
      c,
      "M22 34L58 20L104 32L108 70L84 104L40 108L18 76Z",
      gradient(c, ["#fffdf3", "#f3ead9", "#d8c9c4"]),
      "#9a83a0",
      3,
    );
    c.strokeStyle = "#5c4a70aa";
    c.lineWidth = 5;
    c.beginPath();
    c.moveTo(36, 54);
    c.quadraticCurveTo(48, 44, 58, 54);
    c.quadraticCurveTo(70, 62, 88, 50);
    c.moveTo(40, 78);
    c.lineTo(76, 74);
    c.stroke();
  },
  puff(c) {
    for (const [x, y, r] of [
      [64, 64, 44],
      [44, 56, 32],
      [84, 58, 30],
      [58, 82, 30],
      [80, 80, 26],
    ]) {
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, "#efe6ff66");
      g.addColorStop(0.6, "#d9c8ff33");
      g.addColorStop(1, "#d9c8ff00");
      c.fillStyle = g;
      c.fillRect(0, 0, 128, 128);
    }
  },
  ring(c) {
    radial(c, [
      [0, "#ffffff00"],
      [0.66, "#ffe9b000"],
      [0.84, "#fff2c8cc"],
      [0.9, "#ffe2a266"],
      [1, "#ffe2a200"],
    ]);
  },
  z: (c) => letter(c, "z"),
  Z: (c) => letter(c, "Z"),
};
const names = Object.keys(drawings),
  COLS = 4,
  ROWS = Math.ceil(names.length / COLS);
// How rough each one is. Those left out give off light instead of catching it.
const roughness: Record<string, number> = {
  heart: 0.3,
  star: 0.35,
  note: 0.35,
  notes: 0.35,
  feather: 0.9,
  wing: 0.55,
  insect: 0.5,
  scrap: 0.95,
};
const alias: Record<string, string> = { "♥": "heart", "✦": "twinkle", "✧": "star", "♪": "note", "♫": "notes" };

export function makeSparks(scene: T.Scene, font: string, limit = 140) {
  family = font;
  const canvas = document.createElement("canvas");
  canvas.width = CELL * COLS;
  canvas.height = CELL * ROWS;
  const c = canvas.getContext("2d")!;
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  function draw() {
    c.clearRect(0, 0, canvas.width, canvas.height);
    names.forEach((name, i) => {
      c.save();
      c.translate((i % COLS) * CELL, Math.floor(i / COLS) * CELL);
      c.beginPath();
      c.rect(1, 1, CELL - 2, CELL - 2);
      c.clip();
      drawings[name](c);
      c.restore();
    });
    map.needsUpdate = true;
  }
  draw();
  document.fonts.load("700 96px " + font).then(draw, () => {});

  const g = new T.InstancedBufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const attribute = (name: string, n: number) => {
    const a = new T.InstancedBufferAttribute(new Float32Array(limit * n), n);
    a.setUsage(T.DynamicDrawUsage);
    g.setAttribute(name, a);
    return a;
  };
  const place = attribute("place", 4),
    look = attribute("look", 4),
    before = attribute("before", 2);
  // Where the first, second... of each kind was a frame ago.
  let past = new Map<string, number[]>(),
    present = new Map<string, number[]>();
  const mesh = new T.Mesh(
    g,
    new T.ShaderMaterial({
      uniforms: { map: { value: map }, ...sceneLight },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec4 place; // x, y, half width, half height
        attribute vec4 look;  // rotation, opacity, cell, roughness (below 0 if it glows)
        attribute vec2 before;
        varying vec2 at, dome;
        varying float shown, rough;
        ${motionVertex}
        void main() {
          vec2 grid = vec2(${COLS}., ${ROWS}.);
          vec2 cell = vec2(mod(look.z, grid.x), floor(look.z / grid.x));
          at = (cell + vec2(position.x, -position.y) * .49 + .5) / grid;
          at.y = 1. - at.y;
          shown = look.y;
          rough = look.w;
          float c = cos(look.x), s = sin(look.x);
          vec2 v = position.xy * place.zw;
          v = vec2(c * v.x - s * v.y, s * v.x + c * v.y);
          dome = v / max(place.z, place.w);
          nowAt = projectionMatrix * modelViewMatrix * vec4(v + place.xy, 0., 1.);
          wasAt = projectionMatrix * modelViewMatrix * vec4(v + before, 0., 1.);
          gl_Position = nowAt;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D map;
        varying vec2 at, dome;
        varying float shown, rough;
        ${motionFragment}
        ${pbr}
        void main() {
          vec4 c = texture2D(map, at);
          float a = c.a * shown;
          vec3 col = c.rgb * 1.8;
          if (rough < 0.) a = pow(a, 1.35);
          else col = shade(c.rgb, normalize(vec3(dome * .7, 1.)), rough, 1., 0., smoothstep(.5, 1., length(dome)) * .5);
          gl_FragColor = vec4(col, a);
          motion = vec4(travel(), 0., a);
        }`,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 40;
  scene.add(mesh);
  let n = 0;
  return {
    textures: [map],
    begin() {
      n = 0;
      [past, present] = [present, past];
      present.clear();
    },
    add(kind: string, x: number, y: number, size: number, opacity = 1, turn = 0, wide = 1) {
      if (n >= limit || opacity <= 0.003 || !size) return;
      place.setXYZW(n, x, y, (size / 2) * wide, size / 2);
      const name = alias[kind] ?? kind;
      look.setXYZW(n, turn, Math.min(1, opacity), names.indexOf(name), roughness[name] ?? -1);
      const spots = present.get(name) ?? [],
        [px, py] = past.get(name)?.slice(spots.length, spots.length + 2) ?? [];
      // Further than that, and it is another one that has taken its turn.
      if (px !== undefined && Math.hypot(px - x, py - y) < 60) before.setXY(n, px, py);
      else before.setXY(n, x, y);
      spots.push(x, y);
      present.set(name, spots);
      n++;
    },
    end() {
      g.instanceCount = n;
      mesh.visible = n > 0;
      place.needsUpdate = look.needsUpdate = before.needsUpdate = true;
    },
  };
}
