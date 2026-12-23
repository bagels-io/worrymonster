// Lays the logo and the invitation over the share card's pictures: node art/card.mjs <folder for the tall one>
// Writes src/app/opengraph-image.jpg (what a shared link shows) and worry-monster-tall.jpg (4:5, to post itself).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import sharp from "sharp";

const art = import.meta.dirname;
const data = (file, type) => `data:image/${type};base64,${readFileSync(join(art, file), "base64")}`;
const logo = data("logo.png", "png");
// Asked for as a browser, Google sends the font as woff2.
const font = await fetch("https://fonts.googleapis.com/css2?family=Fredoka:wght@600", {
  headers: { "user-agent": "Mozilla/5.0 Chrome/140" },
}).then((r) => r.text());

const cards = [
  {
    out: join(art, "../src/app/opengraph-image.jpg"),
    picture: data("card.jpg", "jpeg"),
    width: 1200,
    height: 630,
    at: "50% 30%",
    shade: "90deg, #070d24a0, #070d2460 36%, #0000 52%",
    // X lays the page's name over the bottom left corner, from about 520px down on a phone, so the words stop above it.
    css: ".logo { left: 42px; top: 16px; width: 410px } p { left: 62px; top: 382px; font-size: 48px }",
  },
  {
    out: join(process.argv[2] ?? ".", "worry-monster-tall.jpg"),
    picture: data("card-tall.jpg", "jpeg"),
    width: 1080,
    height: 1350,
    at: "50% 100%",
    shade: "#070d2440, #070d2440 38%, #0000 50%",
    css: `.logo { left: 268px; top: 44px; width: 540px } br { display: none }
      p { left: 0; right: 0; top: 545px; font-size: 56px; text-align: center }`,
  },
];

const browser = await chromium.launch();
for (const { out, picture, width, height, at, shade, css } of cards) {
  const page = await browser.newPage({ viewport: { width, height } });
  // The logo's two words, one above the other: each is the whole logo, clipped to its own half.
  await page.setContent(`<style>${font}
    body { margin: 0; height: ${height}px; background: linear-gradient(${shade}), url(${picture}) ${at} / cover }
    .logo { position: absolute; container-type: inline-size; filter: drop-shadow(0 8px 14px #0009) }
    img { position: absolute; width: 190cqw }
    .worry { left: -3cqw; top: -14cqw;
      clip-path: polygon(0 0, 43.8% 0, 43.8% 40%, 44.6% 40%, 44.6% 47%, 44.1% 48%, 44.1% 100%, 0 100%) }
    .monster { left: -85cqw; top: 25cqw;
      clip-path: polygon(43.9% 0, 100% 0, 100% 100%, 45% 100%, 45% 59%, 44.3% 58%, 44.3% 48%, 45.2% 47%, 45.2% 40%, 43.9% 39%) }
    p { position: absolute; margin: 0; font: 600 50px/1.12 Fredoka; color: #fff1cf; text-shadow: 0 3px 12px #000c }
    ${css}</style>
    <div class="logo"><img class="worry" src="${logo}"><img class="monster" src="${logo}"></div>
    <p>Got a worry?<br> Feed it to him.</p>`);
  await page.evaluate(() => Promise.all([document.fonts.load("600 50px Fredoka"), ...[...document.images].map((i) => i.decode())]));
  await sharp(await page.screenshot())
    .jpeg({ quality: 88, mozjpeg: true, chromaSubsampling: "4:4:4" })
    .toFile(out);
}
await browser.close();
