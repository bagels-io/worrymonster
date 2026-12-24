// Two more flags, one with an Easter egg on it and one with GitHub's mark: the muted flag from
// art/flags.png with its icon unpicked, dyed, and a new picture sewn on, cut from the same felt.
//
//   node art/egg.mjs      art/flags.png -> art/flag-egg.png, art/flag-github.png (then run art/flags.mjs)
import sharp from "sharp";

const BOX = { left: 1395, top: 20, width: 624, height: 824 };
// Plain stretches of each felt inside that box, to copy the weave from.
const RED = { x: 205, y: 445, w: 190, h: 150 },
  CREAM = { x: 158, y: 218, w: 85, h: 95 };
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
/**
 * Dyes the bare flag and sews a picture on: `picture` is what to draw, `shape` its outline (for the
 * shadow) and `place` the transform that puts that outline on the flag.
 */
async function flag(name, dye, picture, shape, place = "") {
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
    dye.forEach((c, k) => (felt[i * 4 + k] = Math.min(255, c * shade * (1 - thread) + px[i * 3 + k] * thread)));
    felt[i * 4 + 3] = 255 * alpha;
  }

  const drawn = await svg(picture);
for (let i = 0; i < W * H; i++) {
  const shade = cream(i % W, Math.floor(i / W));
  for (let k = 0; k < 3; k++) drawn[i * 4 + k] = Math.min(255, drawn[i * 4 + k] * shade);
}
const shadow = await sharp(
  await svg(
    `<filter id="f" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="6"/></filter>
     <g filter="url(#f)"><path d="${shape}" transform="translate(3 7) ${place}" fill="#0b2a1c" fill-opacity=".6"/></g>`,
  ),
  { raw: { width: W, height: H, channels: 4 } },
)
  .png()
  .toBuffer();
const raw = { width: W, height: H, channels: 4 };
await sharp(felt, { raw })
  .composite([{ input: shadow }, { input: drawn, raw }])
  .png()
  .toFile(`art/flag-${name}.png`);
}

const egg = "M312 108C398 108 446 236 446 312C446 396 388 446 312 446S178 396 178 312C178 236 226 108 312 108Z";
const inner = "M312 121C388 121 433 240 433 312C433 388 380 433 312 433S191 388 191 312C191 240 236 121 312 121Z";
const zigzag = "M150 296 204 244 258 296 312 244 366 296 420 244 474 296V348L420 296 366 348 312 296 258 348 204 296 150 348Z";
await flag("egg", [60, 126, 94], `<clipPath id="egg"><path d="${egg}"/></clipPath>
   <path d="${egg}" fill="#f2e4c8"/>
   <g clip-path="url(#egg)">
     <path d="${zigzag}" fill="#c9505a"/>
     <g fill="#7d4a92"><circle cx="256" cy="212" r="19"/><circle cx="312" cy="184" r="19"/><circle cx="368" cy="212" r="19"/></g>
     <g fill="#4675ad"><circle cx="258" cy="391" r="21"/><circle cx="312" cy="374" r="21"/><circle cx="366" cy="391" r="21"/></g>
   </g>
   <path d="${inner}" fill="none" stroke="#a8916b" stroke-width="3" stroke-dasharray="13 9" stroke-linecap="round"/>`, egg);

const mark = "M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12";
const place = "translate(168 136) scale(12)";
await flag("github", [205, 118, 44], `<path d="${mark}" transform="${place}" fill="#f2e4c8"/>`, mark, place);
