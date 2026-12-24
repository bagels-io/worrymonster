// Fire, smoke, bubbles, light and everything else that glows or flies. Each piece is a square on
// the graphics card and one shader paints them all, so a whole show costs three draw calls.
// Positions are in pixels from the middle of the screen, y upwards.
import * as T from "three";
import { motionFragment, motionVertex, pbr, sceneLight } from "./light";

const kinds = [
  "glow",
  "flame",
  "puff",
  "smoke",
  "streak",
  "bubble",
  "paper",
  "sprite",
  "ring",
  "ball",
  "rainbow",
  "halo",
] as const;
export type Kind = (typeof kinds)[number];
export type RGB = readonly [number, number, number];
export const sprites = ["flake", "star", "heart", "note", "ghost", "balloon", "planet", "saturn", "rocket"] as const;
export type Sprite = (typeof sprites)[number];
export const fireColor: RGB = [1, 0.5, 0.11];

export type Look = {
  color?: RGB;
  alpha?: number;
  turn?: number;
  /** How far through its life it is, 0 to 1: fire cools and smoke thins. */
  age?: number;
  seed?: number;
  sprite?: Sprite;
  /** How far a flame's tip is blown to its right, as a share of its height. */
  bend?: number;
  /** Drawn behind the monster. */
  behind?: boolean;
  /** 0 paints over what is there, 1 only adds light to it. */
  light?: number;
  /** How fast it is moving, in pixels per second, so it can blur. */
  vx?: number;
  vy?: number;
  /** Smoke only, 0 to 1: how hot it still is. The hottest glows. */
  heat?: number;
};
export type Particle = Look & {
  kind: Kind;
  x: number;
  y: number;
  w: number;
  h?: number;
  /** Pull up (or, below zero, down), in pixels per second per second. For something hot, that is at full heat. */
  rise?: number;
  /** Hot gas (see `heat`): seconds until it has lost most of its heat to the air. It climbs and thickens by it. */
  cools?: number;
  /** Share of its speed lost each second. */
  drag?: number;
  spin?: number;
  /** Size at the end of its life, as a multiple of the start. */
  grow?: number;
  /** Side to side drift: how far, and how fast. */
  sway?: number;
  swing?: number;
  /** Shrinks and widens as if turning over in the air. */
  tumble?: number;
  life: number;
  wait?: number;
  /** Share of its life spent appearing and going. */
  fadeIn?: number;
  fadeOut?: number;
  /** Tapping it pops it. */
  pops?: boolean;
};
type Live = Particle & { age: number; born: number };

const most = { front: 620, back: 420 };
const lamps = 8;

// Two layers of soft, tileable noise, which give the fire and smoke their shapes.
function noiseTexture() {
  const n = 128,
    data = new Uint8Array(n * n * 4);
  const layer = (channel: number) => {
    const sum = new Float32Array(n * n);
    for (let cells = 4, weight = 0.5; cells <= 32; cells *= 2, weight /= 2) {
      const grid = Float32Array.from({ length: cells * cells }, () => Math.random());
      const ease = (f: number) => f * f * (3 - 2 * f);
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          const gx = (x / n) * cells,
            gy = (y / n) * cells;
          const x0 = Math.floor(gx),
            y0 = Math.floor(gy),
            x1 = (x0 + 1) % cells,
            y1 = (y0 + 1) % cells;
          const fx = ease(gx - x0),
            fy = ease(gy - y0);
          const top = grid[y0 * cells + x0] * (1 - fx) + grid[y0 * cells + x1] * fx,
            bottom = grid[y1 * cells + x0] * (1 - fx) + grid[y1 * cells + x1] * fx;
          sum[y * n + x] += weight * (top * (1 - fy) + bottom * fy);
        }
    }
    const low = sum.reduce((a, b) => Math.min(a, b)),
      high = sum.reduce((a, b) => Math.max(a, b));
    sum.forEach((v, i) => (data[i * 4 + channel] = (255 * (v - low)) / (high - low)));
  };
  layer(0);
  layer(1);
  const map = new T.DataTexture(data, n, n);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.magFilter = map.minFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}

const cellSize = 160,
  columns = 3;
function spriteSheet() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = cellSize * columns;
  const c = canvas.getContext("2d")!;
  const shade = (r: number, stops: [number, string][], x = -16, y = -20) => {
    const g = c.createRadialGradient(x, y, 2, 0, 0, r);
    for (const [at, color] of stops) g.addColorStop(at, color);
    return g;
  };
  const draw: Record<Sprite, () => void> = {
    flake() {
      c.strokeStyle = "#fff";
      c.lineCap = "round";
      c.shadowColor = "#cfe6ff";
      c.shadowBlur = 9;
      for (let i = 0; i < 6; i++) {
        c.rotate(Math.PI / 3);
        c.lineWidth = 6;
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(0, -58);
        c.stroke();
        c.lineWidth = 4.5;
        for (const [y, d] of [
          [-25, 13],
          [-41, 12],
        ]) {
          c.beginPath();
          c.moveTo(-d, y - d);
          c.lineTo(0, y);
          c.lineTo(d, y - d);
          c.stroke();
        }
      }
    },
    star() {
      c.lineJoin = "round";
      c.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 26 : 56,
          a = (i * Math.PI) / 5;
        c.lineTo(r * Math.sin(a), -r * Math.cos(a));
      }
      c.closePath();
      c.fillStyle = c.strokeStyle = shade(66, [
        [0, "#fff"],
        [0.55, "#f2f2f2"],
        [1, "#c4c4c4"],
      ]);
      c.lineWidth = 16;
      c.stroke();
      c.fill();
    },
    heart() {
      c.beginPath();
      c.moveTo(0, 52);
      c.bezierCurveTo(-78, 2, -64, -56, -30, -54);
      c.bezierCurveTo(-12, -54, -3, -42, 0, -32);
      c.bezierCurveTo(3, -42, 12, -54, 30, -54);
      c.bezierCurveTo(64, -56, 78, 2, 0, 52);
      c.fillStyle = shade(
        84,
        [
          [0, "#fff"],
          [0.5, "#ededed"],
          [1, "#b9b9b9"],
        ],
        -24,
        -28,
      );
      c.fill();
    },
    note() {
      c.fillStyle = c.strokeStyle = "#fff";
      c.lineWidth = 9;
      c.beginPath();
      c.ellipse(-29, 39, 20, 15, -0.35, 0, 7);
      c.ellipse(35, 27, 20, 15, -0.35, 0, 7);
      c.fill();
      c.beginPath();
      c.moveTo(-14, 34);
      c.lineTo(-14, -44);
      c.lineTo(50, -56);
      c.lineTo(50, 22);
      c.stroke();
      c.lineWidth = 17;
      c.beginPath();
      c.moveTo(-14, -38);
      c.lineTo(50, -50);
      c.stroke();
    },
    ghost() {
      c.beginPath();
      c.moveTo(-46, 66);
      c.bezierCurveTo(-56, 10, -50, -66, 0, -66);
      c.bezierCurveTo(50, -66, 56, 10, 46, 66);
      c.quadraticCurveTo(38, 50, 26, 62);
      c.quadraticCurveTo(14, 74, 2, 60);
      c.quadraticCurveTo(-10, 50, -20, 62);
      c.quadraticCurveTo(-34, 74, -46, 66);
      c.shadowColor = "#cfe2ff";
      c.shadowBlur = 12;
      c.fillStyle = shade(
        92,
        [
          [0, "#fffefa"],
          [0.6, "#e6ecff"],
          [1, "#b3bfee"],
        ],
        -14,
        -34,
      );
      c.fill();
      c.shadowBlur = 0;
      c.fillStyle = "#ffb2c4b0";
      for (const d of [-1, 1]) {
        c.beginPath();
        c.ellipse(d * 27, -6, 9, 6, 0, 0, 7);
        c.fill();
      }
      for (const d of [-1, 1]) {
        c.fillStyle = "#3b2f52";
        c.beginPath();
        c.ellipse(d * 16, -22, 7.5, 10.5, 0, 0, 7);
        c.fill();
        c.fillStyle = "#fff";
        c.beginPath();
        c.arc(d * 16 - 2.4, -26, 2.8, 0, 7);
        c.fill();
      }
      c.fillStyle = "#6c4262";
      c.beginPath();
      c.ellipse(0, -1, 6.5, 8.5, 0, 0, 7);
      c.fill();
      c.fillStyle = "#eef2ff";
      for (const d of [-1, 1]) {
        c.beginPath();
        c.ellipse(d * 48, 14, 13, 9, d * -0.7, 0, 7);
        c.fill();
      }
    },
    balloon() {
      c.strokeStyle = "#fffb";
      c.lineWidth = 2.5;
      c.beginPath();
      c.moveTo(0, 30);
      c.bezierCurveTo(-9, 45, 9, 58, 0, 78);
      c.stroke();
      c.fillStyle = shade(
        70,
        [
          [0, "#fff"],
          [0.22, "#ececec"],
          [0.75, "#c9c9c9"],
          [1, "#9c9c9c"],
        ],
        -14,
        -46,
      );
      c.beginPath();
      c.ellipse(0, -22, 40, 50, 0, 0, 7);
      c.moveTo(-8, 36);
      c.lineTo(0, 25);
      c.lineTo(8, 36);
      c.fill();
    },
    planet() {
      c.fillStyle = shade(
        76,
        [
          [0, "#ffe3c8"],
          [0.45, "#ef9f8d"],
          [1, "#7c4a86"],
        ],
        -26,
        -28,
      );
      c.beginPath();
      c.arc(0, 0, 58, 0, 7);
      c.fill();
      c.clip();
      for (const [x, y, r] of [
        [-12, 18, 15],
        [27, -9, 10],
        [10, 41, 8],
        [-32, -16, 7],
      ]) {
        c.fillStyle = "#6d3c7a55";
        c.beginPath();
        c.arc(x, y, r, 0, 7);
        c.fill();
        c.fillStyle = "#ffd7c04d";
        c.beginPath();
        c.arc(x + 2, y + 3, r * 0.8, 0, 7);
        c.fill();
      }
    },
    saturn() {
      const ring = (from: number, to: number) => {
        for (const [r, color, width] of [
          [68, "#ffe7b8", 6],
          [58, "#d8a7e8cc", 5],
        ] as const) {
          c.strokeStyle = color;
          c.lineWidth = width;
          c.beginPath();
          c.ellipse(0, 0, r, r * 0.27, -0.3, from, to);
          c.stroke();
        }
      };
      ring(Math.PI, Math.PI * 2);
      c.fillStyle = shade(
        52,
        [
          [0, "#eafcff"],
          [0.5, "#83c7de"],
          [1, "#3d5c9f"],
        ],
        -15,
        -16,
      );
      c.beginPath();
      c.arc(0, 0, 38, 0, 7);
      c.fill();
      ring(0, Math.PI);
    },
    rocket() {
      c.fillStyle = "#ef6f78";
      c.beginPath();
      c.moveTo(-20, 18);
      c.quadraticCurveTo(-44, 28, -42, 54);
      c.lineTo(-14, 42);
      c.lineTo(14, 42);
      c.lineTo(42, 54);
      c.quadraticCurveTo(44, 28, 20, 18);
      c.fill();
      const body = c.createLinearGradient(-26, 0, 26, 0);
      body.addColorStop(0, "#fffaf0");
      body.addColorStop(0.55, "#f4e6da");
      body.addColorStop(1, "#b9a5b8");
      c.fillStyle = body;
      c.beginPath();
      c.moveTo(0, -70);
      c.bezierCurveTo(34, -40, 30, 20, 17, 44);
      c.lineTo(-17, 44);
      c.bezierCurveTo(-30, 20, -34, -40, 0, -70);
      c.fill();
      c.save();
      c.clip();
      c.fillStyle = "#ef6f78";
      c.fillRect(-40, -80, 80, 36);
      c.restore();
      c.fillStyle = "#f6c667";
      c.beginPath();
      c.arc(0, -12, 14, 0, 7);
      c.fill();
      c.fillStyle = "#4b74a8";
      c.beginPath();
      c.arc(0, -12, 9.5, 0, 7);
      c.fill();
      c.fillStyle = "#cfeaff";
      c.beginPath();
      c.arc(-3, -15, 3.4, 0, 7);
      c.fill();
    },
  };
  sprites.forEach((name, i) => {
    c.save();
    c.translate(((i % columns) + 0.5) * cellSize, (Math.floor(i / columns) + 0.5) * cellSize);
    draw[name]();
    c.restore();
  });
  const map = new T.CanvasTexture(canvas);
  map.premultiplyAlpha = true;
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  return map;
}

const vertexShader = `
attribute vec4 box;
attribute vec4 paint;
attribute vec4 life;
attribute vec4 more;
uniform vec2 view;
uniform vec2 shake;
varying vec2 p;
varying vec4 tint;
varying vec4 info;
varying vec2 rest;
varying vec3 frameX;
varying vec2 spot;
${motionVertex}
void main(){
  p=position.xy*2.;
  tint=paint;
  info=life;
  rest=more.xy;
  vec2 q=position.xy*box.zw;
  float s=sin(life.x),c=cos(life.x);
  vec2 at=box.xy-shake+vec2(q.x*c-q.y*s,q.x*s+q.y*c);
  frameX=vec3(c,s,0.);
  spot=at+shake;
  nowAt=vec4(at/(view*.5),0.,1.);
  wasAt=vec4((at-more.zw)/(view*.5),0.,1.);
  gl_Position=nowAt;
}`;
// A flame's square is this much bigger than the flame, so its tongues can stray without being cut off:
// in half widths, in heights, and how much of that height is below its root.
const flameWide = "2.4",
  flameTall = "1.4",
  flameRoot = "0.1";
const fragmentShader = `
uniform sampler2D noise;
uniform sampler2D sheet;
uniform float time;
varying vec2 p;
varying vec4 tint;
varying vec4 info;
varying vec2 rest;
varying vec3 frameX;
varying vec2 spot;
uniform vec4 fires[${lamps}];
uniform vec3 fireTint[${lamps}];
${motionFragment}
${pbr}
// A little cushion of a shape, turned with it.
vec3 dome(vec2 q){vec2 v=mat2(frameX.x,frameX.y,-frameX.y,frameX.x)*q;return normalize(vec3(v,sqrt(max(.05,1.-dot(q,q)))));}
// The coolest fire is a deep version of its colour, the hottest nearly white. Any colour works.
vec3 burn(float heat){
  vec3 cool=tint.rgb*tint.rgb,warm=sqrt(tint.rgb);
  vec3 c=mix(cool*.85,tint.rgb,smoothstep(.05,.42,heat));
  c=mix(c,warm*vec3(1.,1.04,1.),smoothstep(.36,.66,heat));
  return mix(c,vec3(1.,.985,.9),smoothstep(.62,1.,heat)*.92);
}
vec3 hue(float h){return .5+.5*cos(6.2832*(h+vec3(0.,.33,.67)));}
// Smoke soaks up the light of a fire near it: most on the side that faces it, and a little right through.
vec3 firelight(vec3 n){
  vec3 l=vec3(0.);
  for(int i=0;i<${lamps};i++){
    if(fires[i].w<=0.)break;
    vec2 to=fires[i].xy-spot;
    float far=length(to),f=max(0.,1.-far/fires[i].z);
    float side=dot(n,normalize(vec3(to,fires[i].z*.25)));
    l+=linear(clamp(fireTint[i],0.,1.))*fires[i].w*f*f*(.35+.95*max(0.,side));
  }
  return l;
}
void main(){
  // gain: how much brighter than its paint it burns. rough: below 0 it isn't lit by the room at all.
  float kind=info.y,age=info.z,seed=info.w,r=length(p),a=0.,gain=1.,rough=-1.;
  vec3 n3=vec3(0.,0.,1.),extra=vec3(0.);
  vec3 c=tint.rgb;
  if(kind<.5){ // glow
    float f=max(0.,1.-r);
    a=f*f*(.45+.55*f)+.6*smoothstep(.16,.0,r);
    c=mix(c,vec3(1.),.75*smoothstep(.2,.0,r));
    gain=1.+1.6*rest.x*smoothstep(.5,.0,r);
  }else if(kind<1.5){ // flame: h is 0 at the root and 1 at the tip, with room around it for stray tongues
    float h=(p.y*.5+.5)*${flameTall}-${flameRoot},up=max(0.,h),x=p.x*${flameWide}-rest.y*up*up;
    // It sways as a whole, more towards the tip, then the air rushing up it tears at its edges.
    float sway=texture2D(noise,vec2(seed,up*.2-time*.42)).r-.5;
    x+=sway*1.7*up*up;
    float curl=texture2D(noise,vec2(x*.13+seed*2.3,up*.3-time*.6)).g-.5;
    float lick=texture2D(noise,vec2(x*.2+seed+curl*.22,up*.42-time*1.05)).r-.5;
    float fine=texture2D(noise,vec2(x*.46+seed*3.1+curl*.3,up*.85-time*1.9)).g-.5;
    float wide=1.32*sqrt(max(0.,h+${flameRoot}*.8))*pow(max(0.,1.-h),.8);
    float ragged=smoothstep(.08,.75,h);
    float v=wide-sqrt(x*x+.03)+.1+(lick*1.5+fine*.6)*ragged-.3*smoothstep(.7,1.2,h);
    a=smoothstep(0.,.2,v)*smoothstep(${flameTall}-${flameRoot},1.,h)*smoothstep(1.,.85,abs(p.x));
    // White hot low in the middle, cooling to its edges and as it climbs.
    float heat=clamp(v*1.6+fine*.35*ragged,0.,1.)*(1.1-.72*smoothstep(.2,1.05,h));
    c=burn(heat);
    gain=.95+1.3*smoothstep(.55,1.,heat);
    // A wick burns blue and see-through at its root.
    float root=smoothstep(.24,-.02,h)*age;
    c=mix(c,vec3(.2,.38,1.),root*.75*smoothstep(.75,.1,heat*(.6+h)));
    a*=1.-.45*root;
    // Fire is thin where it starts, whatever it starts from.
    a*=smoothstep(-${flameRoot},.2,h);
  }else if(kind<3.5){ // a rolling ball of fire, or the smoke it leaves
    vec2 q=p*.2+vec2(seed,seed*1.7);
    float n=.62*texture2D(noise,q+vec2(0.,-time*.07)).r+.38*texture2D(noise,q*2.3+vec2(time*.05,0.)).g;
    if(kind<2.5){
      // Folds within folds: bright where it is still burning, dark and torn where it has burnt out.
      float fold=texture2D(noise,p*.34+vec2(seed*2.7+n*.35,seed-time*.3+n*.3)).g;
      float ridge=1.-abs(2.*fold-1.);
      float v=1.-r+(n-.5)*1.5+(ridge-.6)*.55-age*age*.8;
      a=smoothstep(0.,.42,v)*smoothstep(1.,.75,r)*(1.-.45*age);
      float heat=clamp(v*.9,0.,1.)*(.45+.75*ridge)*(1.12-.95*age);
      c=burn(clamp(heat,0.,1.));
      gain=.9+1.5*(1.-age)*smoothstep(.55,1.,heat);
    }else{
      float v=1.-r+(n-.5)*1.45;
      a=smoothstep(.12,.95,v)*smoothstep(1.,.7,r);
      c*=.72+.5*n+.12*p.y;
      n3=dome(p+(n-.5)*.9);
      rough=1.;
      // Straight from the fire it still glows, deepest where it is thickest.
      float hot=smoothstep(.45,1.,rest.y)*smoothstep(.25,.95,v);
      extra=linear(vec3(1.,.42,.1))*hot*hot*.9*a*tint.a;
    }
  }else if(kind<4.5){ // streak: bright at the top end
    float h=p.y*.5+.5;
    a=smoothstep(1.,.0,abs(p.x)/(.15+.85*h))*h*h*smoothstep(1.,.93,h);
    c=mix(c,vec3(1.),a*.6);
    gain=1.+1.5*h;
  }else if(kind<5.5){ // bubble
    float rim=smoothstep(.55,.95,r)*smoothstep(1.,.96,r);
    float angle=atan(p.y,p.x);
    vec3 film=hue(r*.9+angle*.16+seed+time*.06);
    float shine=smoothstep(.2,.02,length((p-vec2(-.42,.46))*vec2(1.,1.35)))+.55*smoothstep(.13,.02,length(p-vec2(.44,-.47)));
    a=rim*.78+.09*smoothstep(1.,.9,r)+shine*.9;
    c=mix(mix(vec3(.8,.93,1.),film,.4),vec3(1.),clamp(shine,0.,1.));
    // The room, curved across the front of it and upside down across the back.
    float z=sqrt(max(0.,1.-r*r)),fresnel=.03+.97*pow(1.-z,4.);
    vec3 ball=vec3(p,z),film3=mix(vec3(1.),film,.55);
    extra=(mirrored(reflect(vec3(0.,0.,-1.),ball),.04)+.6*mirrored(vec3(-p,.6),.12))*fresnel*film3*smoothstep(1.,.96,r)*tint.a;
  }else if(kind<6.5){ // confetti
    a=smoothstep(1.,.82,max(abs(p.x),abs(p.y)));
    c*=.82+.3*rest.y;
    n3=normalize(vec3(sin(info.x*2.+seed*9.)*.6,cos(info.x*3.+seed*20.)*.5,1.));
    rough=.28;
  }else if(kind<7.5){ // from the sheet
    vec2 q=p*.5;
    if(rest.y==4.)q.x+=.045*sin(p.y*4.2+time*5.)*smoothstep(.3,-1.,p.y);
    float which=floor(rest.y+.5);
    vec2 cell=vec2(mod(which,${columns}.),${columns - 1}.-floor(which/${columns}.));
    vec4 s=texture2D(sheet,(cell+clamp(q+.5,.01,.99))/${columns}.);
    a=s.a;
    c*=s.rgb/max(.001,s.a);
    // Snow and ghosts have a light of their own.
    if(which==0.||which==4.)gain=1.25;
    else{n3=dome(p*.85);rough=which==5.?.12:which>5.5&&which<7.5?.7:.3;}
  }else if(kind<8.5){ // smoke ring
    float n=texture2D(noise,vec2(atan(p.y,p.x)*.32+seed,r*.3-time*.12)).r;
    a=smoothstep(.27+.12*n,.0,abs(r-.7-(n-.5)*.12))*(.55+.7*n);
    c*=.8+.35*n+.12*p.y;
    rough=1.;
  }else if(kind<9.5){ // mirror ball
    float z=sqrt(max(0.,1.-r*r));
    float lat=asin(clamp(p.y,-1.,1.)),lon=atan(p.x,z)+time*.55;
    // Every tile in a row is the same width, or the edges between them smear.
    float row=floor(lat*5.1+.5),across=lon*floor(6.2832*3.82*max(.3,cos(row/5.1)))/6.2832+.5;
    vec2 g=vec2(floor(across),row);
    vec2 f=abs(fract(vec2(across,lat*5.1+.5))-.5);
    float flash=fract(sin(dot(g,vec2(12.9,78.2)))*43758.5);
    float wink=pow(.5+.5*sin(time*2.6+flash*40.),7.);
    c=mix(vec3(.2,.21,.33),vec3(.8,.86,1.),.22+.5*flash*z+.25*p.y)+hue(flash+time*.08)*(.22+wink);
    c*=.45+.55*smoothstep(.5,.4,max(f.x,f.y));
    vec3 tile=normalize(vec3(sin(lon-time*.55)*cos(row/5.1),sin(row/5.1),cos(lon-time*.55)*cos(row/5.1)));
    extra=mirrored(reflect(vec3(0.,0.,-1.),tile),.06)*(.35+wink)*smoothstep(1.,.965,r)*tint.a;
    gain=1.+1.6*wink;
    a=smoothstep(1.,.965,r);
  }else if(kind<10.5){ // rainbow: drawn from left to right as it ages
    float band=(r-.62)/.36;
    float sweep=(atan(p.y,-p.x)+.12)/3.38;
    a=smoothstep(0.,.13,band)*smoothstep(1.,.87,band)*smoothstep(0.,.08,age-sweep)*smoothstep(-.16,.3,p.y);
    c=mix(hue(-(1.-band)*.8),vec3(1.),.2);
  }else{ // halo: the air lit up around a fire, with no bright middle of its own
    float f=max(0.,1.-r);
    a=f*f*(.4+.6*f);
  }
  a*=tint.a;
  if(a<.003)discard;
  c=linear(c)*gain;
  if(rough>=0.){
    vec3 paint=c;
    c=shade(c,n3,rough,1.,rough>.9?.6:0.,0.);
    if(rough>.9)c+=paint*firelight(n3)*2.4;
  }
  // Light adds up faster than paint does, so what only glows fades sooner to look the same.
  float soft=mix(a,pow(a,1.6),rest.x),cover=a*(1.-rest.x);
  gl_FragColor=vec4(c*soft+extra,cover);
  motion=vec4(travel()*cover,0.,max(cover,a*.3));
}`;

// Light multiplies what is already drawn (up to about twice as bright to the eye), so fire really does light up his
// fur and the bedroom, and turning the lamps down darkens both.
const lightShader = `
layout(location=1) out highp vec4 motion;
uniform vec3 ambient;
uniform vec4 lamp[${lamps}];
uniform vec3 color[${lamps}];
uniform vec4 disco;
uniform vec4 ripple;
uniform vec2 view;
uniform float time;
varying vec2 at;
vec3 hue(float h){return .5+.5*cos(6.2832*(h+vec3(0.,.33,.67)));}
void main(){
  vec3 l=ambient;
  for(int i=0;i<${lamps};i++){
    if(lamp[i].w<=0.)continue;
    float f=max(0.,1.-distance(at,lamp[i].xy)/lamp[i].z);
    l+=color[i]*lamp[i].w*f*f*(3.-2.*f);
  }
  if(disco.w>0.){
    // Where each tile of the mirror ball throws its spot, on a wall behind it.
    vec3 ray=normalize(vec3((at-disco.xy)/disco.z,-.8));
    float lat=asin(ray.y)*7.;
    float row=floor(lat),around=max(3.,floor(30.*cos((row+.5)/7.)));
    float lon=(atan(ray.x,-ray.z)/6.2832+time*.022)*around;
    vec2 cell=vec2(floor(lon),row);
    float pick=fract(sin(dot(cell,vec2(41.3,289.1)))*45758.5);
    vec2 q=(vec2(fract(lon),fract(lat))-.5)*vec2(1.,.92);
    l+=hue(pick)*smoothstep(.36,.12,length(q))*step(.36,pick)*disco.w;
  }
  if(ripple.w>0.){
    // Quick to arrive and slower to go, like a swell passing.
    float d=(distance(at,ripple.xy)-ripple.z)/(length(view)*.075);
    d*=d>0.?1.:.4;
    l+=vec3(1.,.8,.48)*exp(-d*d)*ripple.w;
  }
  gl_FragColor=vec4(pow(clamp(l,0.,2.),vec3(2.2))*.5,1.);
  motion=vec4(.5);
}`;

function layer(count: number, uniforms: Record<string, T.IUniform>, order: number) {
  const square = new T.PlaneGeometry(1, 1);
  const geometry = new T.InstancedBufferGeometry();
  geometry.index = square.index;
  geometry.setAttribute("position", square.attributes.position);
  const buffer = (name: string, width: number) => {
    const a = new T.InstancedBufferAttribute(new Float32Array(count * width), width).setUsage(T.DynamicDrawUsage);
    geometry.setAttribute(name, a);
    return a;
  };
  const buffers = [buffer("box", 4), buffer("paint", 4), buffer("life", 4), buffer("more", 4)] as const;
  const mesh = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: T.CustomBlending,
      blendSrc: T.OneFactor,
      blendDst: T.OneMinusSrcAlphaFactor,
      side: T.DoubleSide,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  return { mesh, geometry, buffers, count, used: 0 };
}

/** What is left of its heat after a while, in cooling times. The hottest gas also shines its heat away. */
export function cooled(heat: number, time: number) {
  // Newton's cooling with a fourth-power loss on top, solved exactly, so any frame length gives the same.
  const e = Math.exp(-3 * time),
    h3 = heat ** 3;
  return heat * Math.cbrt(e / (1 + GLOW_LOSS * h3 * (1 - e)));
}
const GLOW_LOSS = 1.5;
/** Slow whirls in the air, the same for everything near by, so smoke curls instead of scattering. */
export function eddy(x: number, y: number, t: number, speed: number) {
  const a = x * 0.019 + Math.sin(y * 0.011 - t * 0.6) * 1.3,
    b = y * 0.017 - t * 1.1;
  return { x: speed * Math.sin(b + 0.6 * Math.sin(a)), y: 0.5 * speed * Math.sin(a + 0.8 * Math.sin(b)) };
}
const still = { x: 0, y: 0 };
const clamp = (x: number) => Math.min(1, Math.max(0, x));
export function makeFx(scene: T.Scene) {
  const uniforms = {
    noise: { value: noiseTexture() },
    sheet: { value: spriteSheet() },
    time: { value: 0 },
    view: { value: new T.Vector2(1, 1) },
    shake: { value: new T.Vector2() },
    fires: { value: Array.from({ length: lamps }, () => new T.Vector4()) },
    fireTint: { value: Array.from({ length: lamps }, () => new T.Vector3()) },
    ...sceneLight,
  };
  const front = layer(most.front, uniforms, 35),
    back = layer(most.back, uniforms, 0.5);
  const room = {
    ambient: { value: new T.Vector3(1, 1, 1) },
    lamp: uniforms.fires,
    color: uniforms.fireTint,
    disco: { value: new T.Vector4() },
    ripple: { value: new T.Vector4() },
    time: uniforms.time,
    view: uniforms.view,
  };
  const lighting = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: room,
      vertexShader:
        "uniform vec2 view;varying vec2 at;void main(){at=position.xy*view*.5;gl_Position=vec4(position.xy,0.,1.);}",
      fragmentShader: lightShader,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: T.CustomBlending,
      blendSrc: T.DstColorFactor,
      blendDst: T.SrcColorFactor,
    }),
  );
  lighting.frustumCulled = false;
  // After him and his hat, before the note and the crumbs and stars.
  lighting.renderOrder = 28;
  scene.add(back.mesh, lighting, front.mesh);

  let live: Live[] = [],
    lit = 0,
    clock = 0,
    share = 1,
    step = 0;
  const white: RGB = [1, 1, 1];
  // Draw something for this frame only.
  function put(kind: Kind, x: number, y: number, w: number, h: number, look: Look = {}) {
    const to = look.behind ? back : front;
    if (to.used >= to.count) return;
    const i = to.used++;
    const [r, g, b] = look.color ?? white;
    const [box, paint, life, more] = to.buffers;
    if (kind === "flame") {
      const tall = Number(flameTall),
        up = h * (tall / 2 - Number(flameRoot) - 0.5),
        turn = look.turn ?? 0;
      box.setXYZW(i, x - Math.sin(turn) * up, y + Math.cos(turn) * up, w * Number(flameWide), h * tall);
    } else box.setXYZW(i, x, y, w, h);
    paint.setXYZW(i, r, g, b, (look.alpha ?? 1) * share);
    life.setXYZW(i, look.turn ?? 0, kinds.indexOf(kind), look.age ?? 0, look.seed ?? 0);
    more.setXYZW(
      i,
      look.light ?? 0,
      // In half widths of the flame, as its shader measures.
      kind === "flame" ? ((look.bend ?? 0) * 2 * h) / w : look.sprite ? sprites.indexOf(look.sprite) : (look.heat ?? 0),
      (look.vx ?? 0) * step,
      (look.vy ?? 0) * step,
    );
  }
  const add = (particle: Particle) => {
    if (live.length < most.front + most.back) live.push({ seed: Math.random(), ...particle, age: 0, born: clock });
  };
  function light(x: number, y: number, reach: number, color: RGB, strength: number) {
    if (lit >= lamps || strength * share <= 0.004) return;
    room.lamp.value[lit].set(x, y, reach, strength * share);
    room.color.value[lit++].set(...color);
  }
  return {
    put,
    add,
    light,
    /** How much of everything put, lit or dimmed from here on shows, for fading a show out early. */
    share(k: number) {
      share = k;
    },
    /** How bright the room is, 1 being as painted. */
    dim(r: number, g: number, b: number) {
      room.ambient.value.set(1 + (r - 1) * share, 1 + (g - 1) * share, 1 + (b - 1) * share);
    },
    /** A mirror ball's spots: where it hangs, how far they spread and how bright they are. */
    disco(x: number, y: number, spread: number, strength: number) {
      room.disco.value.set(x, y, spread, strength * share);
    },
    /** A ring of light on its way out from a point, for this frame only: how far it has come, and how bright it is. */
    ripple(x: number, y: number, radius: number, strength: number) {
      room.ripple.value.set(x, y, radius, strength);
    },
    get busy() {
      return live.length > 0;
    },
    clear() {
      live = [];
    },
    /** Pop the nearest bubble or balloon to a point, if one is there. */
    pop(x: number, y: number) {
      let best: Live | undefined,
        distance = Infinity;
      for (const item of live) {
        if (!item.pops || item.age < 0) continue;
        const d = Math.hypot(item.x - x, item.y - y);
        if (d < Math.max(24, item.w * 0.5) && d < distance) {
          best = item;
          distance = d;
        }
      }
      if (best) live.splice(live.indexOf(best), 1);
      return best;
    },
    /** Move everything on, then hand it to the graphics card. Call it once a frame, last. */
    frame(time: number, dt: number, width: number, height: number, shakeX: number, shakeY: number) {
      clock = time;
      step = dt;
      uniforms.time.value = time % 1000;
      uniforms.view.value.set(width, height);
      uniforms.shake.value.set(shakeX, shakeY);
      live = live.filter((item) => {
        if (item.wait && item.wait > 0) {
          item.wait -= dt;
          return true;
        }
        item.age += dt;
        const f = item.age / item.life;
        if (f >= 1 || item.y < -height * 0.75) return false;
        const keep = Math.exp(-(item.drag ?? 0) * dt);
        let up = item.rise ?? 0,
          air = still;
        if (item.cools) {
          item.heat = cooled(item.heat ?? 1, dt / item.cools);
          up *= item.heat;
          // As it slows down, the turning air of the room takes it along.
          air = eddy(item.x, item.y, time, (1 - item.heat) * item.w * 0.55);
        }
        item.vx = air.x + ((item.vx ?? 0) - air.x) * keep;
        item.vy = air.y + ((item.vy ?? 0) - air.y) * keep + up * dt;
        item.x += item.vx * dt;
        item.y += item.vy * dt;
        item.turn = (item.turn ?? 0) + (item.spin ?? 0) * dt;
        // Hot gas cools by mixing with the air around it, so it spreads just as fast as it cools.
        const spread = item.cools ? 1 - (item.heat ?? 0) : 1 - (1 - f) ** 2;
        const scale = 1 + ((item.grow ?? 1) - 1) * spread;
        const seed = item.seed ?? 0;
        const flip = item.tumble ? Math.cos(item.age * item.tumble + seed * 9) : 1;
        const shown =
          clamp(f / Math.max(0.001, item.fadeIn ?? 0.08)) * clamp((1 - f) / Math.max(0.001, item.fadeOut ?? 0.4));
        put(
          item.kind,
          item.x + (item.sway ?? 0) * Math.sin(item.age * (item.swing ?? 2) + seed * 40),
          item.y,
          item.w * scale,
          (item.h ?? item.w) * scale * (item.tumble ? Math.max(0.12, Math.abs(flip)) : 1),
          {
            ...item,
            age: f,
            alpha: (item.alpha ?? 1) * shown,
            turn: item.kind === "streak" ? Math.atan2(-item.vx, item.vy) : item.turn,
          },
        );
        return true;
      });
      for (const { mesh, geometry, buffers, used } of [front, back]) {
        mesh.visible = used > 0;
        geometry.instanceCount = used;
        for (const buffer of used ? buffers : []) {
          buffer.clearUpdateRanges();
          buffer.addUpdateRange(0, used * buffer.itemSize);
          buffer.needsUpdate = true;
        }
      }
      front.used = back.used = 0;
      const { x, y, z } = room.ambient.value;
      lighting.visible =
        lit > 0 ||
        room.disco.value.w > 0 ||
        room.ripple.value.w > 0 ||
        Math.max(...[x, y, z].map((v) => Math.abs(v - 1))) > 0.004;
      for (let i = lit; i < lamps; i++) room.lamp.value[i].w = 0;
      lit = 0;
    },
    /** Send everything to the graphics card before the first show needs it. */
    warm(renderer: T.WebGLRenderer) {
      renderer.initTexture(uniforms.noise.value);
      renderer.initTexture(uniforms.sheet.value);
      front.mesh.visible = back.mesh.visible = lighting.visible = true;
    },
  };
}
export type Fx = ReturnType<typeof makeFx>;
