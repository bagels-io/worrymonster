// The flags that are the page's top buttons, with their pictures sewn on (the second and third
// are the same button, with sound and without): cut out of their green background and laid side by side. The
// egg and GitHub's mark come last, from pictures of their own (art/egg.mjs).
//
//   node art/flags.mjs      art/flags.png, art/flag-*.png -> public/img/flags.webp
import sharp from "sharp";

const W = 200,
  H = 264,
  COUNT = 4;
const { data, info } = await sharp("art/flags.png").removeAlpha().raw().toBuffer({ resolveWithObject: true });
const { width, height } = info;
const out = Buffer.alloc(width * height * 4);
for (let i = 0; i < width * height; i++) {
  const [r, g, b] = data.subarray(i * 3, i * 3 + 3);
  const other = Math.max(r, b);
  // How green it is says how much background shows through, and that green is taken out of the edges.
  out.set([r, Math.min(g, other), b, 255 * Math.min(1, Math.max(0, 1.12 - Math.max(0, g - other) / 150))], i * 4);
}
const solid = (x, y) => out[(y * width + x) * 4 + 3] > 128;
const flags = [];
for (let x = 0, from = -1; x <= width; x++) {
  let ink = 0;
  if (x < width) for (let y = 0; y < height; y++) ink += solid(x, y) ? 1 : 0;
  if (ink > 8 && from < 0) from = x;
  if (ink <= 8 && from >= 0) {
    if (x - from > 100) flags.push([from, x]);
    from = -1;
  }
}
if (flags.length !== COUNT) throw new Error(`Found ${flags.length} flags, not ${COUNT}`);
const raw = { raw: { width, height, channels: 4 } };
const pieces = await Promise.all(
  flags.map(async ([left, right], i) => {
    let top = 0,
      bottom = height - 1;
    const filled = (y) => {
      for (let x = left; x < right; x++) if (solid(x, y)) return true;
      return false;
    };
    while (!filled(top)) top++;
    while (!filled(bottom)) bottom--;
    const input = await sharp(out, raw)
      .extract({ left, top, width: right - left, height: bottom - top + 1 })
      .resize(W, H, { fit: "fill" })
      .png()
      .toBuffer();
    return { input, left: i * W, top: 0 };
  }),
);
for (const name of ["egg", "github"]) {
  const input = await sharp(`art/flag-${name}.png`).trim().resize(W, H, { fit: "fill" }).png().toBuffer();
  pieces.push({ input, left: pieces.length * W, top: 0 });
}
await sharp({ create: { width: W * pieces.length, height: H, channels: 4, background: "#0000" } })
  .composite(pieces)
  .webp({ quality: 90 })
  .toFile("public/img/flags.webp");
