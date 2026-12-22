import { gesture, chooseIdle, sleepYawnClock, type Face, type Gesture } from "./idle";
import { fumble, pulse, type Burst, type Guest, type Meal, type Tickle } from "./surprises";
import { coatMotion } from "./coat";
import * as T from "three";
import { skull, torso, sculptArm, sculpt } from "./sculpt";

type Pose = "sleep" | "idle" | "open" | "chew" | "burp" | "happy";
type Art = HTMLImageElement | HTMLCanvasElement;
const masks = {
  feet: "M240 740H790V912H240Z",
  upLeft: "M167 457H292L321 529Q322 570 388 593L326 648L159 604Z",
  upRight: "M846 448H748L699 526Q686 565 637 596L703 653L851 616Z",
  head: "M180 160H855V528L721 535 Q685 579 624 594 Q510 630 393 593 Q333 578 302 533 L180 533Z",
  torso: "M340 532H682 Q660 592 708 665 L757 769 V917H262V660L325 599Z",
  left: "M180 522L325 540L366 589L312 653Q291 679 283 729L180 767Z",
  right: "M846 521L693 539L650 584L679 646Q706 690 727 744L850 769Z",
};
// Only the pixels around each mask need cleaning: x, y, width, height.
const boxes = {
  feet: [240, 740, 550, 172],
  upLeft: [159, 457, 229, 191],
  upRight: [637, 448, 214, 205],
  head: [180, 160, 675, 471],
  torso: [257, 532, 500, 385],
  left: [180, 522, 187, 245],
  right: [650, 521, 200, 248],
};
const textures: T.Texture[] = [];
type Part = keyof typeof masks;
function canvas() {
  const c = document.createElement("canvas");
  c.width = c.height = 1024;
  return c.getContext("2d", { willReadFrequently: true })!;
}
async function load(name: string) {
  const img = new Image();
  img.src = "/img/" + name + ".webp";
  await img.decode();
  return img;
}
// The studio backdrop leaves a pale outline in the fur. Recolour the outer
// few pixels from the nearest clean fur, let them fall into shade and
// feather them, so he melts into the dim room instead of being cut out.
const RIM = 11;
function cleanEdge(d: Uint8ClampedArray, w: number, [x0, y0, x1, y1]: number[]) {
  const depth = new Uint8Array(w * w),
    reach = new Uint8Array(w * w).fill(255),
    from = new Int32Array(w * w);
  for (let y = y0; y < y1; y++)
    for (let i = y * w + x0, end = y * w + x1; i < end; i++) depth[i] = d[i * 4 + 3] < 128 ? 0 : 255;
  // Two sweeps give each pixel its distance from the backdrop, then two more
  // find the closest pixel deep enough in the fur to have a clean colour.
  for (let y = y0 + 1; y < y1; y++)
    for (let i = y * w + x0 + 1, end = y * w + x1; i < end; i++) {
      const near = Math.min(depth[i - 1], depth[i - w]) + 1;
      if (near < depth[i]) depth[i] = near;
    }
  for (let y = y1 - 2; y >= y0; y--)
    for (let i = y * w + x1 - 2, end = y * w + x0; i >= end; i--) {
      const near = Math.min(depth[i + 1], depth[i + w]) + 1;
      if (near < depth[i]) depth[i] = near;
      if (depth[i] >= RIM) {
        reach[i] = 0;
        from[i] = i;
      }
    }
  for (let y = y0 + 1; y < y1; y++)
    for (let i = y * w + x0 + 1, end = y * w + x1; i < end; i++) {
      const j = reach[i - 1] < reach[i - w] ? i - 1 : i - w;
      if (reach[j] + 1 < reach[i]) {
        reach[i] = reach[j] + 1;
        from[i] = from[j];
      }
    }
  for (let y = y1 - 2; y >= y0; y--)
    for (let i = y * w + x1 - 2, end = y * w + x0; i >= end; i--) {
      const j = reach[i + 1] < reach[i + w] ? i + 1 : i + w;
      if (reach[j] + 1 < reach[i]) {
        reach[i] = reach[j] + 1;
        from[i] = from[j];
      }
    }
  for (let y = y0; y < y1; y++)
    for (let i = y * w + x0, end = y * w + x1; i < end; i++) {
      if (depth[i] >= RIM || reach[i] > RIM * 3) continue;
      const mix = Math.min(1, (RIM - depth[i]) / (RIM * 0.6)),
        shade = 0.52 + (0.48 * depth[i]) / RIM,
        a = i * 4,
        b = from[i] * 4;
      for (let k = 0; k < 3; k++) d[a + k] = (d[a + k] + (d[b + k] - d[a + k]) * mix) * shade;
      d[a + 3] *= Math.min(1, depth[i] / 7) ** 1.3;
    }
}
const maskCache: Partial<Record<Part, Uint8Array>> = {};
function maskAlpha(mask: Part) {
  const cached = maskCache[mask];
  if (cached) return cached;
  const c = canvas();
  // A soft shadow cast from off to the side. Safari has no canvas blur filter.
  c.shadowColor = "white";
  c.shadowBlur = 6;
  c.shadowOffsetX = 2048;
  c.translate(-2048, 0);
  c.fill(new Path2D(masks[mask]));
  const rgba = c.getImageData(0, 0, 1024, 1024).data,
    alpha = new Uint8Array(1024 * 1024);
  for (let i = 0; i < alpha.length; i++) alpha[i] = rgba[i * 4 + 3];
  return (maskCache[mask] = alpha);
}
function material(src: Art, mask: Part) {
  const c = canvas();
  c.drawImage(src, 0, 0);
  const pixels = c.getImageData(0, 0, 1024, 1024),
    d = pixels.data;
  // Leave room to measure the distance to edges just outside the part.
  const [x, y, w, h] = boxes[mask],
    pad = 2 * RIM,
    box = [x - pad, y - pad, x + w + pad, y + h + pad];
  for (let p = box[1] * 1024; p < box[3] * 1024; p++) {
    const i = p * 4;
    if ((p & 1023) < box[0] || (p & 1023) >= box[2] || !d[i + 3]) continue;
    const peak = Math.max(d[i], d[i + 2]),
      g = d[i + 1];
    if (g < 65 || g < peak + 10) continue;
    const coverage = Math.min(1, Math.max(0, (peak - 10) / 90), Math.max(0, 1 - (g - peak) / 243));
    d[i + 3] *= coverage;
    const edge = 1 / Math.max(0.54, coverage);
    d[i] *= edge;
    d[i + 2] *= edge;
    d[i + 1] = Math.min(peak * 0.88, g) * edge;
  }
  const alpha = maskAlpha(mask);
  cleanEdge(d, 1024, box);
  // Cut the part out last, so only the real silhouette counts as an edge.
  // Keep the colour under transparent pixels: a canvas would turn it black
  // and draw a dark line along every joint.
  for (let i = 3; i < d.length; i += 4) d[i] *= alpha[i >> 2] / 255;
  c.putImageData(pixels, 0, 0);
  const tex = new T.DataTexture(new Uint8Array(d.buffer), 1024, 1024);
  tex.userData.canvas = c.canvas;
  tex.flipY = true;
  tex.magFilter = T.LinearFilter;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  textures.push(tex);
  return new T.MeshLambertMaterial({
    map: tex,
    alphaTest: 0.06,
    transparent: true,
  });
}
// The burp photo has a paw against the left cheek. Reflect the clear
// fur up to the lip so the entire sleeping smile can be replaced.
function burpMuzzle(source: Art) {
  const c = canvas();
  c.drawImage(source, 0, 0);
  c.translate(1030, 0);
  c.scale(-1, 1);
  c.drawImage(source, 547, 458, 110, 130, 547, 458, 110, 130);
  return c.canvas;
}
function face(base: Art, feature: Art, eyes: boolean, mouth: boolean) {
  const c = canvas();
  c.drawImage(base, 0, 0);
  const patch = canvas();
  // Draw off to the side and keep only the soft shadow. Safari has no canvas
  // blur filter, which left hard edges around his eyes and mouth.
  const aside = 2048;
  patch.shadowColor = "white";
  patch.shadowBlur = 12;
  patch.shadowOffsetX = aside;
  patch.fillStyle = "white";
  patch.beginPath();
  if (eyes)
    for (const x of [430, 598]) {
      patch.moveTo(x - aside + 59, 436);
      patch.ellipse(x - aside, 436, 59, 48, 0, 0, 7);
    }
  if (mouth) {
    patch.moveTo(626 - aside, 526);
    patch.ellipse(516 - aside, 526, 110, 52, 0, 0, 7);
  }
  patch.fill();
  patch.shadowColor = "transparent";
  patch.globalCompositeOperation = "source-in";
  patch.drawImage(feature, 0, 0);
  c.drawImage(patch.canvas, 0, 0);
  return c.canvas;
}
// Register the front standing view at the same hip width as the seated rig.
// The reference toes touch the ground at row 300, aligned to rig row 891.
function standingTexture(sheet: Art) {
  const legs = canvas();
  legs.drawImage(sheet, 96, 245, 181, 61, 512 - 90 * 2.78, 891 - 55 * 2.55, 181 * 2.78, 61 * 2.55);
  return material(legs.canvas, "feet");
}

function expressionGeometry(head: T.Mesh) {
  const g = head.geometry;
  const jaw = g.attributes.position.clone() as T.BufferAttribute,
    cheeks = jaw.clone();
  const weights: number[] = head.userData.weights;
  for (let i = 0; i < jaw.count; i++) {
    const x = weights[i * 3] - 514,
      y = weights[i * 3 + 1];
    const chin = Math.exp(-((x / 95) ** 2 + ((y - 555) / 42) ** 2));
    const cheek = Math.exp(-(((Math.abs(x) - 115) / 58) ** 2 + ((y - 512) / 57) ** 2));
    jaw.setY(i, jaw.getY(i) - chin * 22);
    jaw.setZ(i, jaw.getZ(i) - chin * 14);
    cheeks.setX(i, cheeks.getX(i) + Math.sign(x) * cheek * 15);
    cheeks.setZ(i, cheeks.getZ(i) + cheek * 16);
  }
  g.morphAttributes.position = [jaw, cheeks];
  head.updateMorphTargets();
}
// Register the open palm and closed paw to the same shoulder pivot.
// The palm texture blends independently of the joint rotations.
function palmBlend(arm: T.SkinnedMesh, raised: T.MeshLambertMaterial, d: number) {
  const c = canvas(),
    x = 512 + d * 177;
  c.translate(x, 588);
  c.rotate(d * 1.61);
  c.drawImage(raised.map!.userData.canvas, -x, -588);
  const palm = new T.CanvasTexture(c.canvas);
  palm.colorSpace = T.SRGBColorSpace;
  textures.push(palm);
  const blend = (arm.userData.blend = { value: 0 });
  const mat = arm.material as T.Material,
    coat = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    coat(shader, renderer);
    shader.uniforms.palm = { value: palm };
    shader.uniforms.openHand = blend;
    shader.fragmentShader =
      "uniform sampler2D palm;uniform float openHand;\n" +
      shader.fragmentShader.replace(
        "#include <map_fragment>",
        `
    vec4 a=texture2D(map,vMapUv),b=texture2D(palm,vMapUv);
    float coverage=mix(a.a,b.a,openHand);
    vec3 cloth=mix(a.rgb*a.a,b.rgb*b.a,openHand)/max(.001,coverage);
    vec2 hand = vec2(abs(vMapUv.x*1024.-512.)-177.,436.-vMapUv.y*1024.);
    float shoulderRadius=length((hand-vec2(28.,39.))/vec2(68.,73.));
    coverage*=1.-smoothstep(.94,1.18,shoulderRadius)*(1.-smoothstep(-12.,48.,hand.y));
    float along=dot(hand,vec2(.53,.848));
    float cap=length(hand-vec2(.53,.848)*max(43.,along));
    coverage*=1.-smoothstep(42.,58.,cap)*(1.-smoothstep(30.,90.,along));
    diffuseColor*=vec4(cloth,coverage);
   `,
      );
  };
  textures.splice(textures.indexOf(raised.map!), 1);
  raised.map!.dispose();
  raised.dispose();
}
export function makeMonster(scene: T.Scene) {
  const root = new T.Group(),
    rig = new T.Group();
  scene.add(root);
  root.add(rig);
  rig.scale.setScalar(100 / 670);
  rig.position.z = -24;
  scene.add(new T.HemisphereLight(0xfffaff, 0xffefff, 2.94));
  const lamp = new T.DirectionalLight(0xfff4de, 0.53);
  lamp.position.set(5, 7, 6);
  scene.add(lamp);
  const fallback = new T.MeshLambertMaterial({ color: 0xc2a3da });
  const head = sculpt(rig, [220, 207, 824, 623], [514, 460, 89], skull, fallback, 4);
  expressionGeometry(head);
  // The neck enters the chest below the jaw. Lower cervical movement
  // carries the skull on an arc, with finer nods at the upper joint.
  const neck = new T.Group(),
    skullBase = new T.Group();
  rig.add(neck);
  neck.position.set(2, 309, 42);
  neck.add(skullBase);
  skullBase.position.set(0, 47, 30);
  skullBase.add(head);
  head.position.set(0, 75, 17);
  const aim = new T.Vector3(),
    shoulders = new T.Vector3();

  const body = sculpt(rig, [260, 520, 766, 902], [512, 890, 0], torso, fallback);
  const arms = [-1, 1].map((d) => sculptArm(rig, d, fallback));
  // Soft fur edges need whatever is behind them drawn first.
  body.renderOrder = 1;
  head.renderOrder = 3;
  let hasLegs = false;

  const readyAssets = Promise.allSettled([
    ...["idle", "chew", "open", "burp"].map(load),
    load("turnaround"),
    load("gestures"),
  ]);
  const faces: Partial<Record<Face, T.MeshLambertMaterial>> = {};
  const { apply, uniforms } = coatMotion();
  rig.visible = false;
  const ready = readyAssets
    .then((results) => {
      const [base, chew, open, burp, legs, gestures] = results.map((result) =>
        result.status === "fulfilled" ? result.value : undefined,
      );
      if (!base || !open) throw new Error("Missing character art");
      const coatOfBody = material(open, "torso");
      body.material = coatOfBody;
      // Row two, column four has a round yawn distinct from the laugh.
      if (gestures) {
        const sheet = gestures;
        const patch = canvas();
        patch.drawImage(sheet, 858, 350, 76, 53, 396, 446, 240, 167);
        faces.yawn = material(face(base, patch.canvas, false, true), "head");
      }
      arms[0].material = material(base, "left");
      arms[1].material = material(base, "right");
      faces.sleep = material(base, "head");
      faces.chew = chew ? material(chew, "head") : faces.sleep;

      faces.open = material(face(base, open, true, true), "head");
      faces.laugh = material(face(base, open, false, true), "head");
      faces.happy = faces.open;
      faces.idle = material(face(base, open, true, false), "head");
      faces.burp = !burp
        ? faces.open
        : material(face(face(base, open, true, false), burpMuzzle(burp), false, true), "head");
      for (const m of new Set(Object.values(faces))) apply(m, "head");
      apply(coatOfBody, "torso");
      if (legs) {
        const sheet = legs;
        const pads = standingTexture(sheet);
        hasLegs = true;
        const coat = coatOfBody.onBeforeCompile;
        coatOfBody.onBeforeCompile = (shader, renderer) => {
          coat(shader, renderer);
          shader.uniforms.pads = { value: pads.map };
          shader.fragmentShader =
            "uniform sampler2D pads;uniform float standing;\n" +
            shader.fragmentShader.replace(
              "#include <map_fragment>",
              `
          vec4 sitting=texture2D(map,vMapUv);
          vec4 upright=texture2D(pads,vMapUv);
          float amount=smoothstep(.17,.77,standing)*smoothstep(766.,789.,1024.*(1.-vMapUv.y));
          float coverage=mix(sitting.a,upright.a,amount);
          vec3 furColor=mix(sitting.rgb*sitting.a,upright.rgb*upright.a,amount)/max(.001,coverage);
          diffuseColor*=vec4(furColor,coverage);
          `,
            );
        };
        coatOfBody.customProgramCacheKey = () => "torso-standing";
        coatOfBody.needsUpdate = true;
      }
      arms.forEach((arm, i) => {
        apply(arm.material as T.Material, "arm");
        palmBlend(arm, material(open, i ? "upRight" : "upLeft"), i ? 1 : -1);
      });
      rig.visible = true;
    })
    .catch(() => {
      const placeholder = new T.Mesh(new T.SphereGeometry(36), fallback);
      placeholder.position.y = 40;
      root.add(placeholder);
    });

  let replyStart = -10,
    previousPose: Pose | undefined;
  const pickIdle = chooseIdle();
  const sleepYawn = sleepYawnClock();
  let last = 0,
    next = 0,
    action: Gesture | null = null,
    began = -20;
  const wave = pulse;
  function animate(
    pose: Pose,
    time: number,
    u: number,
    x: number,
    y: number,
    still: boolean,
    jig: number,
    {
      guest,
      phase = 0,
      trackX = 0,
      trackY = 0,
      tickle = "squeak",
      side = 1,
      meal = "bank",
      burst = "fountain",
      hatTap = -10,
      bagTap = -10,
      typing = false,
      listening = false,
    }: {
      guest?: Guest | null;
      phase?: number;
      trackX?: number;
      trackY?: number;
      tickle?: Tickle;
      side?: number;
      meal?: Meal;
      burst?: Burst;
      hatTap?: number;
      bagTap?: number;
      typing?: boolean;
      listening?: boolean;
    } = {},
  ) {
    if (!rig.visible) return;
    if (pose === "happy" && previousPose !== "happy") replyStart = time;
    previousPose = pose;
    const delta = Math.max(0, time - last);
    const a = still || !last ? 1 : 1 - Math.exp(-15 * (time - last));
    last = time;
    const follow = <K extends PropertyKey>(o: { [key in K]: number } | number[], k: K, v: number) => {
      const at = o as Record<K, number>;
      at[k] += (v - at[k]) * a;
    };
    const t = still ? 0 : time,
      sleep = pose === "sleep",
      chew = pose === "chew",
      open = pose === "open",
      happy = pose === "happy",
      burp = pose === "burp";
    const beat = chew && !still && u < 3.2 ? Math.sin(phase * 2 * Math.PI) : 0;
    const age = time - jig;
    const reacting = !still && u < 0 && !listening && !typing;
    const intensity = reacting ? wave(age, 1.45) : 0;
    const shy = tickle === "shy" ? intensity : 0;
    const flaps = tickle === "flap" ? intensity : 0;
    const sway = tickle === "sway" ? intensity * Math.sin(age * 9) : 0;
    const hiccups = reacting && tickle === "hiccups" ? wave(age, 0.54) + wave(age - 0.56, 0.66) : 0;
    const laugh = tickle === "hiccups" ? hiccups : shy ? wave(age - 0.55, 0.84) : intensity;
    const tick = laugh * Math.sin(age * (tickle === "squeak" ? 30 : 17));
    const lean =
      chew && !still && u < 3.2
        ? Math.sin(phase * Math.PI) * { lob: 0.125, bank: 0.045, zigzag: 0.16, swoop: 0.075, bounce: 0.1 }[meal]
        : 0;
    const fly = guest && !still ? guest : null;
    const watch = fly ? Math.min(1, fly.scale) : 0;
    const fumbling = !still && u < 0;
    const hatFix = fumble(fumbling ? time - hatTap : -1),
      bagFix = fumble(fumbling ? time - bagTap : -1);
    const fixing = Math.max(hatFix.shock, hatFix.reach, bagFix.shock, bagFix.reach);
    const quiet = pose === "idle" && u < 0 && !typing && !listening && !still && !intensity && !guest && !fixing;
    if (!quiet || !next) {
      next = t + 4 + Math.random() * 4;
      action = null;
    } else if (t >= next) {
      action = pickIdle();
      began = t;
      next = t + 7 + Math.random() * 7;
    }
    const elapsed = t - began;
    const yawnAge = sleepYawn(sleep && !still, t);
    const moment = yawnAge === null ? gesture(action, elapsed) : gesture("yawn", yawnAge);
    uniforms.toes.value = moment.toes;
    follow(uniforms.standing, "value", hasLegs ? moment.stand : 0);
    const standing = (root.userData.standing = uniforms.standing.value);
    const rise = standing * 109;
    follow(uniforms.swing, "value", moment.bag + 0.18 * beat + 0.16 * tick + 0.28 * wave(u - 1.24, 0.58));

    follow(uniforms.hatKnock, "value", hatFix.knock);
    follow(uniforms.bagKnock, "value", bagFix.knock);
    const shock = Math.max(hatFix.shock, bagFix.shock);
    const doff = action === "tip" ? wave(elapsed, 1.75) : 0;
    const tip = Math.max(doff, hatFix.reach);
    const stretch = action === "stretch" ? wave(elapsed, 2.65) : 0;
    const curious = action === "curious" ? wave(elapsed, 2.1) : 0;
    const hello = action === "wave" ? wave(elapsed, 2.4) : 0;
    const focus = typing || listening;
    const blink = !still && pose === "idle" && (t % 4.83 < 0.14 || stretch > 0.62 || shy > 0.6);

    const gulp = still ? 0 : wave(u - 1.21, 0.58);
    const hiccup =
      burp && !still ? (burst === "spiral" ? wave(u - 3.7, 0.38) + 0.8 * wave(u - 4.1, 0.34) : wave(u - 3.7, 0.52)) : 0;
    head.material =
      faces[
        (moment.face === "yawn" && !faces.yawn ? "laugh" : moment.face) ??
          (laugh > 0.14 ? (flaps > 0.4 ? "open" : "laugh") : shock > 0.25 ? "burp" : blink ? "sleep" : pose)
      ] ?? fallback;
    uniforms.clockFur.value = t;
    uniforms.wind.value = still
      ? 0
      : 0.67 + moment.wind + 1.25 * laugh + 0.85 * Math.abs(beat) + 1.6 * hiccup + 0.6 * stretch;
    uniforms.twitch.value = still
      ? 0
      : moment.ear + tick + beat * 0.52 + wave(t % 6.2, 0.32) - 0.58 * wave((t % 6.2) - 0.24, 0.3) + 0.5 * hello;
    uniforms.tip.value = moment.hat + doff + beat * 0.14 + tick * 0.2 + hiccups * 0.7 + hiccup * 0.4;
    uniforms.belly.value = gulp + tick * 0.32 + hiccup + moment.yawn * 0.5;
    const gaze = uniforms.glance.value;
    follow(
      gaze,
      0,
      still ? 0 : fly ? fly.x * 10 : open ? 12 * trackX : x * 8 * (1 - fixing) + 7 * hatFix.reach - 10 * bagFix.reach,
    );
    follow(
      gaze,
      1,
      still
        ? 0
        : fly
          ? (fly.y - 0.65) * 10
          : open
            ? trackY * 12
            : focus || (u >= 0 && u < 1)
              ? -4
              : -y * 7 * (1 - fixing) + 8 * hatFix.reach - 8 * bagFix.reach,
    );
    follow(
      aim,
      "z",
      (sleep ? -0.165 + 0.14 * moment.yawn : happy ? 0.075 : 0) +
        moment.tilt +
        0.019 * Math.sin(t * 1.7) +
        tick * 0.07 +
        side * sway * 0.21 +
        shy * 0.17 * side +
        lean +
        (fly ? -0.25 * fly.x * watch : 0) +
        curious * 0.19 -
        tip * 0.12 +
        0.1 * bagFix.reach -
        0.05 * hatFix.shock +
        (focus && !still ? 0.075 : 0),
    );
    follow(
      aim,
      "y",
      still || sleep ? 0 : x * 0.24 + 0.03 * Math.sin(t) + trackX * 0.38 + (fly ? fly.x * 0.28 * watch : 0),
    );
    follow(
      aim,
      "x",
      sleep
        ? 0.05 + moment.nod
        : open
          ? -0.07
          : burp
            ? -0.12
            : moment.nod +
              beat * 0.092 +
              (still
                ? 0
                : y * 0.095 -
                  stretch * 0.14 +
                  tip * 0.08 +
                  0.13 * bagFix.reach -
                  0.07 * shock +
                  (focus ? 0.07 : 0) -
                  laugh * 0.1),
    );
    follow(
      neck.position,
      "y",
      309 +
        rise +
        moment.lift +
        hiccups * 21 -
        shy * 17 +
        flaps * 11 +
        beat * 7 +
        tick * 13 +
        stretch * 18 +
        hiccup * 13 -
        gulp * 8,
    );
    const lag = still ? 1 : 1 - Math.exp(-6 * delta);
    shoulders.lerp(aim, lag);
    neck.rotation.set(aim.x * 0.59, aim.y * 0.58, aim.z * 0.72, "YXZ");
    skullBase.rotation.set(aim.x * 0.41, aim.y * 0.42, aim.z * 0.28, "YXZ");
    const compression = neck.position.y - 309 - rise;
    neck.position.x = 2 - shoulders.z * 49 + shoulders.y * 24;
    neck.position.z = 42 + shoulders.x * 43;
    skullBase.position.y = 47;
    uniforms.shoulder.value = [neck.position.x - 2, compression * 0.48, shoulders.z * 0.27];
    follow(
      head.morphTargetInfluences!,
      0,
      open
        ? 0.7
        : chew
          ? 0.35 + 0.35 * beat
          : burp
            ? 0.35
            : happy
              ? 0.14 + 0.1 * Math.sin(t * 14)
              : laugh * 0.5 + moment.yawn * 0.65,
    );
    follow(head.morphTargetInfluences!, 1, chew ? 0.68 + 0.32 * beat : laugh * 0.63);
    const contented = happy && !still ? wave(time - replyStart, 3.1) : 0;
    const brace = moment.brace;
    arms.forEach((arm, i) => {
      const d = i * 2 - 1;
      const salute = i ? hello * 1.78 : 0;
      const waveBeat = i ? hello * Math.sin(elapsed * 13) : 0;
      const lift =
        (open
          ? 1.5 + trackX * d * 1.25
          : happy
            ? 1.61 + 0.1 * Math.sin(t * 5)
            : 0.028 * Math.sin(t * 2) + beat * 0.09) +
        moment.arm +
        flaps * (1.94 + 0.32 * Math.sin(age * 20)) +
        hiccups * (d === side ? 1.84 : 0.23) +
        (d === side ? shy * 0.74 : 0) +
        d * sway * 0.32 +
        lean * d * 1.5 +
        stretch * 2.02 +
        salute +
        tip * (i ? 2.78 : 0.12) -
        laugh * (0.32 + 0.08 * Math.sin(age * 27));
      const rub = moment.rub;
      const hug = Math.max(tickle === "sway" ? intensity : 0, i ? contented : 0);
      const tuck = T.MathUtils.smoothstep(hug, 0.06, 0.72);
      const adjust = i ? 0 : Math.max(moment.bag, bagFix.reach);
      const angle =
        T.MathUtils.lerp(lift, -1.26 + 0.12 * Math.sin(time * 7), tuck) -
        rub * (3.24 + 0.069 * Math.sin(elapsed * 16 + i)) -
        0.7 * adjust -
        0.67 * brace;
      // Share the reach between the shoulder and forearm. Keep the paw
      // near its original target when touching the eyes, hat or satchel.
      const [, elbow, wrist] = arm.skeleton.bones;
      const raised = T.MathUtils.smoothstep(angle, 0, 1.6);
      const curl =
        0.48 * raised +
        0.28 * salute +
        0.18 * waveBeat -
        0.31 * stretch -
        0.56 * rub -
        0.79 * tuck -
        0.49 * adjust -
        0.41 * laugh -
        0.22 * brace +
        0.12 * beat;
      const reach = still ? angle : angle - 0.46 * curl;
      // Critically damped angular spring preserves velocity at pose changes.
      const dt = Math.min(0.1, delta),
        frequency = rub ? 22 : 19;
      const error = arm.rotation.z - d * reach;
      const impulse = (arm.userData.velocity || 0) + frequency * error;
      const decay = Math.exp(-frequency * dt);
      arm.rotation.z = still ? d * reach : d * reach + (error + impulse * dt) * decay;
      arm.userData.velocity = still ? 0 : (impulse - frequency * (error + impulse * dt)) * decay;
      // Let the heavier elbow trail the shoulder and the paw follow last.
      const drag = Math.tanh((arm.userData.velocity * d) / 5);
      const bend = d * (curl - 0.38 * drag);
      const flick = d * (0.39 * waveBeat - 0.25 * drag - 0.14 * raised + 0.15 * tick + 0.08 * moment.yawn);
      elbow.rotation.z = still ? 0 : T.MathUtils.damp(elbow.rotation.z, bend, 12, delta);
      wrist.rotation.z = still ? 0 : T.MathUtils.damp(wrist.rotation.z, flick, 9, delta);
      const extension = d * (arm.rotation.z + 0.46 * elbow.rotation.z);
      arm.position.x = d * 177 + uniforms.shoulder.value[0];
      arm.position.y =
        uniforms.shoulder.value[1] +
        d * 177 * uniforms.shoulder.value[2] +
        303 +
        rise +
        rub * (15 + 9 * Math.sin(elapsed * 14 + i)) +
        adjust * 13 +
        (i ? 38 * tip + 22 * hatFix.reach : 14 * bagFix.reach * (1 - bagFix.knock));
      arm.position.z = 40 + rub * 95 + adjust * 67 + tuck * 90 + brace * 103 + (i ? 135 * tip : 75 * bagFix.reach);
      arm.renderOrder = arm.position.z > 90 ? 4 : 2;
      arm.scale.set(1 + rub * 0.13, 1 + tuck * 0.2 + rub * 0.18 + brace * 0.72 + (i ? 0.71 * tip : 0), 1);
      arm.position.y -= brace * 26 + tuck * 19;
      arm.userData.blend.value = T.MathUtils.smoothstep(extension, 0.46, 1.46);
      follow(arm.rotation, "x", laugh * -0.17 - 0.025 - 0.13 * raised);
      arm.scale.x += stretch * 0.19 + (i ? 0.05 * tip : 0);
    });
    return moment.props;
  }
  return { root, animate, ready, textures };
}
