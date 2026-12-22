import * as T from "three";

// Coordinates use the artwork's 900-unit design width. The overlay shares
// the room plane's transform, including the extension below the floor.
const panes = [
  "M120 65L145 67V161L99 160Z M153 68L184 71L200 163L153 161Z M94 169L145 170V265L101 267Z M154 171L199 172V262L154 265Z",
  "M380 88L402 90V169L362 168Z M410 91L447 95L453 171L411 170Z M357 176L403 178V253L364 255Z M411 178L452 179V249L411 252Z",
].map((path) => new Path2D(path));
const bulbs = [
  [322, 73],
  [332, 100],
  [332, 126],
  [330, 150],
  [332, 183],
  [332, 213],
  [326, 243],
  [325, 267],
  [487, 93],
  [489, 114],
  [490, 137],
  [488, 158],
  [489, 180],
  [487, 199],
  [492, 221],
  [505, 240],
  [523, 239],
  [542, 229],
  [556, 244],
  [572, 240],
  [589, 235],
  [608, 235],
  [625, 246],
  [645, 259],
  [669, 263],
  [692, 257],
  [716, 246],
  [740, 234],
  [764, 244],
  [792, 256],
  [825, 265],
  [860, 254],
  [888, 234],
];
const clamp = (x) => Math.max(0, Math.min(1, x));
const brightness = (age, duration) =>
  age < 0 || age > duration ? 0 : Math.sin((Math.PI * age) / duration);
const glows = new Map();
function glow(c, x, y, r, strength, color = "255,192,88") {
  if (strength <= 0) return;
  if (!glows.has(color)) {
    const tile = document.createElement("canvas");
    tile.width = tile.height = 128;
    const ctx = tile.getContext("2d"),
      g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [stop, alpha] of [
      [0, 1],
      [0.16, 0.62],
      [0.5, 0.17],
      [1, 0],
    ])
      g.addColorStop(stop, "rgba(" + color + "," + alpha + ")");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    glows.set(color, tile);
  }
  c.globalAlpha = clamp(strength);
  c.drawImage(glows.get(color), x - r, y - r, r * 2, r * 2);
  c.globalAlpha = 1;
}
function meteor(c, f, offset, reverse) {
  if (f <= 0 || f >= 1) return;
  c.save();
  c.translate(reverse ? 460 : 345, 99 + offset);
  if (reverse) c.scale(-1, 1);
  c.rotate(0.49);
  const x = f * 150;
  c.globalAlpha = clamp(Math.sin(f * Math.PI) * 2);
  const trail = c.createLinearGradient(x - 46, 0, x, 0);
  trail.addColorStop(0, "rgba(177,214,255,0)");
  trail.addColorStop(1, "#fff2c4");
  c.fillStyle = trail;
  c.beginPath();
  c.moveTo(x - 46, 0);
  c.lineTo(x, -1.1);
  c.lineTo(x, 1.1);
  c.fill();
  glow(c, x, 0, 9, 0.9, "214,231,255");
  c.fillStyle = "#fff";
  c.beginPath();
  c.arc(x, 0, 1.55, 0, Math.PI * 2);
  c.fill();
  c.restore();
}
export function roomEffects(bg, play) {
  const canvas = document.createElement("canvas");
  canvas.width = 1440;
  canvas.height = 576;
  const c = canvas.getContext("2d");
  c.scale(1.6, 1.6);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.minFilter = T.LinearFilter;
  map.generateMipmaps = false;
  const layer = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
  );
  layer.scale.y = 360 / (2 * 506.25);
  layer.position.set(0, 0.5 - layer.scale.y / 2, 0.1);
  bg.add(layer);
  const wrap = document.createElement("div");
  wrap.id = "room-controls";
  document.body.prepend(wrap);
  let shower = -50,
    chase = -50,
    lit = false,
    automatic = 5,
    shoot = -50,
    which = 1,
    last = -1,
    clock = 0,
    refresh = true;
  const lights = [];
  function control(label, x, y, w, h, fn) {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-label", label);
    button.onclick = () => {
      fn(button);
      refresh = true;
    };
    wrap.append(button);
    lights.push({ button, x, y, w, h });
    return button;
  }
  control("Wish on the moon", 406, 172, 102, 167, () => {
    shower = clock;
    play("sparkle", 1.16);
  });
  control("Send a shooting star", 150, 165, 105, 175, () => {
    shower = clock;
    play("sparkle", 0.95);
  });
  control("Light up the fairy lights", 691, 248, 390, 42, () => {
    chase = clock;
    play("sparkle", 1.04);
  });
  control("Twinkle the curtain lights", 489, 153, 28, 138, () => {
    chase = clock - 0.42;
    play("sparkle", 1.12);
  });
  control("Illuminate the constellation", 670, 162, 76, 102, (b) => {
    lit = !lit;
    b.setAttribute("aria-pressed", String(lit));
  }).setAttribute("aria-pressed", "false");
  // Animate the painted cloud banks by sampling along a soft local flow
  // field. The influence ends before the woodwork and the moon.
  bg.material.onBeforeCompile = (shader) => {
    shader.uniforms.skyTime = skyTime;
    shader.fragmentShader =
      "uniform float skyTime;\n" +
      shader.fragmentShader.replace(
        "#include <map_fragment>",
        `
    vec2 p=vec2(vMapUv.x*900.,(1.-vMapUv.y)*1012.5);
    vec2 q=p;
    if(p.y>112. && p.y<240. && p.x<460.){
      float offset=0.;
      for(int i=0;i<2;i++){
        vec2 loc=p-vec2(float(i)*258.,float(i)*9.);
        float a=smoothstep(99.,116.,loc.x)*(1.-smoothstep(134.,145.,loc.x));
        float b=smoothstep(155.,166.,loc.x)*(1.-smoothstep(184.,197.,loc.x));
        float upper=1.-smoothstep(9.,19.,abs(loc.y-141.));
        float lower=1.-smoothstep(10.,24.,abs(loc.y-211.));
        float right=1.-smoothstep(9.,22.,abs(loc.y-201.));
        offset+=a*(upper*sin(skyTime*.25)+lower*sin(skyTime*.19))*5.5+b*right*sin(skyTime*.22)*6.;
      }
      q.x-=offset;
    }
    diffuseColor*=texture2D(map,vec2(q.x/900.,1.-q.y/1012.5));
   `,
      );
  };
  const skyTime = { value: 0 };
  let previous = 0;
  return ({ W, H, cam, t, still, blocked, quiet, petSize }) => {
    const dt = previous ? Math.min(0.1, t - previous) : 0;
    previous = t;
    const scale = 1 / (1 + 500 / cam.position.z);
    const w = bg.scale.x * scale,
      h = bg.scale.y * scale;
    const left = (W - w) / 2 - cam.position.x * scale,
      top = (H - h) / 2 - (bg.position.y - cam.position.y) * scale;
    wrap.hidden = blocked;
    for (const item of lights) {
      const { button, x, y, w: width, h: height } = item;
      const cx = left + (x * w) / 900,
        cy = top + (y * h) / 1012.5;
      const bw = Math.max(44, (width * w) / 900),
        bh = Math.max(44, (height * h) / 1012.5);
      const l = Math.max(x === 691 ? W / 2 + petSize / 2 : 0, cx - bw / 2),
        r = Math.min(W, cx + bw / 2);
      button.hidden = r - l < 24 || cy < 0 || cy > H;
      if (!button.hidden)
        Object.assign(button.style, {
          left: l + "px",
          top: cy - bh / 2 + "px",
          width: r - l + "px",
          height: bh + "px",
        });
    }
    if (!still && !quiet && !blocked) clock += dt;
    skyTime.value = still ? 0 : clock;
    // The same lights fall on whoever is sitting on the rug.
    const mood = {
      dim: 1,
      moon: 1 + (still ? 0 : 0.9 * brightness(clock - shower, 2.75) + 0.05 * Math.sin(clock * 0.7)),
      lamp:
        1 +
        (still
          ? 0
          : 0.3 * brightness(clock - chase, 2.4) +
            0.022 * Math.sin(clock * 5) +
            0.013 * Math.sin(clock * 11.3)),
    };
    if (!refresh && clock - last < 0.05) return mood;
    refresh = false;
    last = clock;
    if (clock > automatic) {
      shoot = clock;
      automatic = clock + 12 + Math.random() * 15;
      which = Math.random() < 0.7 ? 1 : 0;
    }
    c.clearRect(0, 0, 900, 360);
    c.globalCompositeOperation = "lighter";
    for (let i = 0; i < 2; i++) {
      c.save();
      c.clip(panes[i]);
      if (!i) c.translate(-257, -12);
      if (!still) {
        if (which === i) meteor(c, (clock - shoot) / 1.17, 4, false);
        for (let j = 0; j < 4; j++)
          meteor(c, (clock - shower - j * 0.4) / 1.06, j * 15, i === 0);
      }
      c.restore();
    }
    const moon = still ? 0 : brightness(clock - shower, 2.75);
    glow(
      c,
      430,
      130,
      46,
      0.11 + moon * 0.55 + 0.055 * Math.sin(clock * 1.45),
      "255,236,173",
    );
    for (const [i, [x, y]] of bulbs.entries()) {
      const pulse = still ? 0 : brightness(clock - chase - i * 0.054, 0.72);
      glow(
        c,
        x,
        y,
        13 + 8 * pulse,
        0.16 + 0.13 * Math.sin(clock * 1.4 + i * 1.3) + pulse * 0.75,
      );
    }
    glow(
      c,
      420,
      309,
      32,
      0.15 + 0.032 * Math.sin(clock * 5) + 0.016 * Math.sin(clock * 11),
    );
    if (lit) {
      glow(c, 670, 162, 51, 0.42, "161,193,255");
      for (const [x, y] of [
        [650, 141],
        [686, 134],
        [661, 158],
        [680, 170],
        [657, 190],
      ])
        glow(c, x, y, 9, 0.87 + 0.13 * Math.sin(clock * 2 + x));
    }
    map.needsUpdate = true;
    return mood;
  };
}
