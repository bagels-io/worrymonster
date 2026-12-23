// The fourth flag, with an Easter egg on it: the muted flag from art/flags.png with its icon unpicked,
// dyed green, and an egg sewn on, cut from the same felt.
//
//   node art/egg.mjs      art/flags.png -> art/flag-egg.png (then run art/flags.mjs)
import sharp from "sharp";

const BOX = { left: 1395, top: 20, width: 624, height: 824 };
// Plain stretches of each felt inside that box, to copy the weave from.
const RED = { x: 205, y: 445, w: 190, h: 150 },
  CREAM = { x: 158, y: 218, w: 85, h: 95 };
const GREEN = [60, 126, 94];
const { width: W, height: H } = BOX;
const px = await sharp("art/flags.png").extract(BOX).removeAlpha().raw().toBuffer();
const ramp = (x, a, b) => Math.min(1, Math.max(0, (x - a) / (b - a)));
const light = (i) => (px[i * 3] + px[i * 3 + 1] + px[i * 3 + 2]) / 3;

// How light the felt is at a point against its average, repeating the patch back and forth.
function weave({ x: left, y: top, w, h }) {
  let sum = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) sum += light((top + y) * W + left + x);
  const fold = (v, n) => (v % (2 * n) < n ? v % n : n - 1 - (v % n));
  return (x, y) => light((top + fold(y, h)) * W + left + fold(x, w)) / (sum / (w * h));
}
const red = weave(RED),
  cream = weave(CREAM);
let average = 0;
for (let y = 0; y < RED.h; y++) for (let x = 0; x < RED.w; x++) average += light((RED.y + y) * W + RED.x + x);
average /= RED.w * RED.h;

const svg = (body) =>
  sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${body}</svg>`))
    .ensureAlpha()
    .raw()
    .toBuffer();

// Where the old icon was, softly, so its shadow goes too.
const old = await svg(
  `<filter id="f"><feGaussianBlur stdDeviation="5"/></filter>
   <path filter="url(#f)" d="M130 190H225L300 112H342V178L380 190 480 180V350L380 360 342 345V420H300L225 350H130Z"/>`,
);
const felt = Buffer.alloc(W * H * 4);
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const i = y * W + x;
    const [r, g, b] = px.subarray(i * 3, i * 3 + 3);
    const alpha = Math.min(1, Math.max(0, 1.12 - Math.max(0, g - Math.max(r, b)) / 150));
    const gone = old[i * 4 + 3] / 255;
    // The stitches have less colour than the felt, and keep what they have.
    const thread = ramp(g / Math.max(1, r), 0.6, 0.78) * ramp(r, 150, 200) * (alpha > 0.98 ? 1 : 0) * (1 - gone);
    const shade = (light(i) / average) * (1 - gone) + red(x, y) * gone;
    GREEN.forEach((c, k) => (felt[i * 4 + k] = Math.min(255, c * shade * (1 - thread) + px[i * 3 + k] * thread)));
    felt[i * 4 + 3] = 255 * alpha;
  }

const egg = "M312 108C398 108 446 236 446 312C446 396 388 446 312 446S178 396 178 312C178 236 226 108 312 108Z";
const inner = "M312 121C388 121 433 240 433 312C433 388 380 433 312 433S191 388 191 312C191 240 236 121 312 121Z";
const zigzag = "M150 296 204 244 258 296 312 244 366 296 420 244 474 296V348L420 296 366 348 312 296 258 348 204 296 150 348Z";
const drawn = await svg(
  `<clipPath id="egg"><path d="${egg}"/></clipPath>
   <path d="${egg}" fill="#f2e4c8"/>
   <g clip-path="url(#egg)">
     <path d="${zigzag}" fill="#c9505a"/>
     <g fill="#7d4a92"><circle cx="256" cy="212" r="19"/><circle cx="312" cy="184" r="19"/><circle cx="368" cy="212" r="19"/></g>
     <g fill="#4675ad"><circle cx="258" cy="391" r="21"/><circle cx="312" cy="374" r="21"/><circle cx="366" cy="391" r="21"/></g>
   </g>
   <path d="${inner}" fill="none" stroke="#a8916b" stroke-width="3" stroke-dasharray="13 9" stroke-linecap="round"/>`,
);
for (let i = 0; i < W * H; i++) {
  const shade = cream(i % W, Math.floor(i / W));
  for (let k = 0; k < 3; k++) drawn[i * 4 + k] = Math.min(255, drawn[i * 4 + k] * shade);
}
const shadow = await sharp(
  await svg(
    `<filter id="f" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="6"/></filter>
     <path d="${egg}" transform="translate(3 7)" fill="#0b2a1c" fill-opacity=".6" filter="url(#f)"/>`,
  ),
  { raw: { width: W, height: H, channels: 4 } },
)
  .png()
  .toBuffer();
const raw = { width: W, height: H, channels: 4 };
await sharp(felt, { raw })
  .composite([{ input: shadow }, { input: drawn, raw }])
  .png()
  .toFile("art/flag-egg.png");
