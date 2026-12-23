// The icons of the installed app: his face, cut out of its green background, on the night sky of the splash.
//
//   node art/icons.mjs      art/open.png -> public/icons/
import sharp from "sharp";

const { data, info } = await sharp("art/open.png").removeAlpha().raw().toBuffer({ resolveWithObject: true });
const { width, height } = info;
const out = Buffer.alloc(width * height * 4);
for (let i = 0; i < width * height; i++) {
  const [r, g, b] = data.subarray(i * 3, i * 3 + 3);
  const other = Math.max(r, b);
  // As in flags.mjs: how green it is says how much background shows through.
  out.set([r, Math.min(g, other), b, 255 * Math.min(1, Math.max(0, 1.12 - Math.max(0, g - other) / 150))], i * 4);
}
const cut = await sharp(out, { raw: { width, height, channels: 4 } }).png().toBuffer();
const sky = (size) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
  <defs><radialGradient id="g" cy=".45"><stop stop-color="#5b4f96"/><stop offset="1" stop-color="#221f45"/></radialGradient></defs>
  <rect width="100%" height="100%" fill="url(#g)"/></svg>`);

// `side` is the square of the drawing that is shown, from `top`: a closer look, or room for a round mask.
async function icon(name, size, side, top) {
  const box = { left: Math.round(521 - side / 2), top, width: side, height: side };
  const him = await sharp(cut).extract(box).resize(size, size).png().toBuffer();
  await sharp(sky(size))
    .composite([{ input: him }])
    .removeAlpha()
    .png({ palette: true, quality: 90 })
    .toFile(`public/icons/${name}.png`);
}
await icon("192", 192, 610, 170);
await icon("512", 512, 610, 170);
await icon("maskable", 512, 780, 80);
await icon("apple", 180, 610, 170);
