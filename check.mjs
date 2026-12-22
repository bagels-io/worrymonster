import assert from "node:assert/strict";
import { chromium } from "playwright";
const b = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
const p = await b.newPage({ viewport: { width: 390, height: 844 } });
p.on("pageerror", console.error);
const root = process.env.TEST_URL || "http://localhost:5183";
const held = [];
for (const asset of ["gestures.webp", "reply-20.mp3"]) {
  const gate = Promise.withResolvers();
  const seen = Promise.withResolvers();
  held.push({ gate, seen });
  await p.route("**/" + asset, async (route) => {
    seen.resolve();
    await gate.promise;
    await route.continue();
  });
}
await p.goto(root, { waitUntil: "domcontentloaded" });
await Promise.all(held.map(({ seen }) => seen.promise));
for (const { gate } of held) {
  await p.waitForTimeout(750);
  assert(await p.isVisible("#loading"));
  assert(!(await p.isVisible("#wake")));
  gate.resolve();
}
await p.waitForSelector("#wake");
await p.waitForSelector("#badge:not([data-waiting])");
const eaten = async () =>
  Number((await p.locator("#count").innerText()).replaceAll(",", ""));
const before = await eaten();
assert(!(await p.isVisible("#loading")));
await p.screenshot({ path: "/tmp/sleep.jpg" });
await p.click("#wake");
await p.fill("textarea", "I want to hurt myself");
await p.click("#feed");
await p.click("#back", { timeout: 3000 });
await p.fill("textarea", "tomorrow");
await p.waitForTimeout(500);
await p.screenshot({ path: "/tmp/idle.jpg" });
await p.click("#feed");
await p.waitForSelector("#again", { timeout: 20000 });
await p.waitForTimeout(800);
await p.screenshot({ path: "/tmp/happy.jpg" });
assert.equal(await eaten(), before + 1);
// Afterwards he goes home by himself, still awake.
await p.waitForSelector("#again", { state: "hidden", timeout: 30000 });
assert.equal(await p.evaluate(() => document.body.dataset.state), "idle");
await p.setViewportSize({ width: 1366, height: 768 });
await p.emulateMedia({ reducedMotion: "reduce" });
await p.route("**/chew.webp", (r) => r.abort());
await p.route("**/gulp.mp3", (r) => r.abort());
await p.reload();
await p.waitForSelector("#wake");
assert(!(await p.isVisible("#loading")));
await p.screenshot({ path: "/tmp/wide.jpg" });
await b.close();
