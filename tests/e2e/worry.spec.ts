import { expect, test, type Page } from "@playwright/test";

// textContent, as innerText is empty while the splash still hides the badge.
const eaten = async (page: Page) => Number.parseInt((await page.locator("#count").textContent())!.replaceAll(",", ""));
// Where he is and how big: the button over him follows both.
const place = async (page: Page) => (await page.locator("#pet").getAttribute("style"))!;
const noSidewaysScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

let errors: string[];
test.beforeEach(({ page }) => {
  errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
});
test.afterEach(() => expect(errors).toEqual([]));

test("health check answers", async ({ request }) => {
  expect((await request.get("/up")).ok()).toBe(true);
});

test("the splash stays until his art and voice are ready", async ({ page }) => {
  const held: { release: () => void; seen: Promise<void> }[] = [];
  for (const asset of ["atlas.webp", "reply-20.mp3"]) {
    const gate = Promise.withResolvers<void>();
    const seen = Promise.withResolvers<void>();
    held.push({ release: gate.resolve, seen: seen.promise });
    await page.route(`**/${asset}?*`, async (route) => {
      seen.resolve();
      await gate.promise;
      await route.continue();
    });
  }
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await Promise.all(held.map(({ seen }) => seen));
  for (const { release } of held) {
    await page.waitForTimeout(750);
    await expect(page.locator("#loading")).toBeVisible();
    await expect(page.locator("#wake")).toBeHidden();
    release();
  }
  await expect(page.locator("#wake")).toBeVisible();
  await expect(page.locator("#loading")).toBeHidden();
});

test("wake him, get real help for a serious worry, and feed him an everyday one", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#badge")).not.toHaveAttribute("data-waiting");
  const before = await eaten(page);
  await noSidewaysScroll(page);
  // He says hello, and not for long: on a busy machine it can come and go between two looks, so note it down.
  await page.evaluate(() => {
    const hello = document.querySelector<HTMLElement>("#hello")!;
    new MutationObserver(() => {
      if (hello.checkVisibility()) hello.dataset.said = hello.textContent;
    }).observe(hello, { attributeFilter: ["hidden"] });
  });
  await page.click("#wake");
  await expect(page.locator("#hello")).toHaveAttribute("data-said", /\w/);
  const first = await page.locator("#hello").getAttribute("data-said");
  await expect(page.locator("#hello")).toBeHidden();

  await page.fill("textarea", "I want to hurt myself");
  await page.click("#feed");
  await expect(page.getByRole("link", { name: "Find a helpline" })).toBeVisible();
  await page.click("#back");

  await page.fill("textarea", "tomorrow");
  await noSidewaysScroll(page);
  const settled = async () => {
    const before = await place(page);
    await page.waitForTimeout(500);
    return before === (await place(page));
  };
  await expect.poll(settled).toBe(true);
  // From here on he keeps his place and his size.
  await page.evaluate(() => {
    const pet = document.querySelector("#pet")!;
    new MutationObserver(() => pet.setAttribute("data-moved", pet.getAttribute("style")!)).observe(pet, {
      attributeFilter: ["style"],
    });
  });
  await page.click("#feed");
  await expect(page.locator("#done")).toBeVisible();
  await expect.poll(() => eaten(page)).toBe(before + 1);
  // Every word of his reply turns up, and the count reads as one number after its digits roll.
  await expect(page.locator("#reply")).toHaveAttribute("data-said");
  await expect(page.locator("#reply > span").last()).toHaveCSS("opacity", "1");
  // His reply waits to be read, then he goes home, still awake.
  await page.waitForTimeout(6000);
  await page.click("#letter");
  await expect(page.locator("#done")).toBeHidden();
  await expect(page.locator("#app")).toHaveAttribute("data-state", "idle");
  // Ready for another worry, he says a different hello.
  await expect(page.locator("#hello")).not.toHaveAttribute("data-said", first!);
  await expect(page.locator("#hello")).toBeHidden();
  await expect(page.locator("#pet")).not.toHaveAttribute("data-moved");
});

test("the new look can be tried without adding to the count", async ({ page }) => {
  const sent: string[] = [];
  page.on("request", (r) => r.method() === "POST" && sent.push(new URL(r.url()).pathname));
  // Quicker to draw.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/demo");
  await expect(page.locator("#badge")).not.toHaveAttribute("data-waiting");
  await page.click("#wake");
  await page.fill("textarea", "tomorrow");
  await page.click("#feed");
  await expect(page.locator("#reply")).toHaveAttribute("data-said");
  await noSidewaysScroll(page);
  expect(sent).toEqual([]);
});

test("a magic word sets off a show, and things in his room can be tapped", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#badge")).not.toHaveAttribute("data-waiting");
  await page.click("#wake");
  const before = await eaten(page);
  await page.fill("textarea", "Dragon!");
  await page.click("#feed");
  await expect(page.locator("#reply")).toContainText("Spicy");
  await expect.poll(() => eaten(page)).toBe(before + 1);
  await page.click("#letter");
  await expect(page.locator("#app")).toHaveAttribute("data-state", "idle");
  // Out of sight on a phone, whose screen only shows the middle of the room.
  for (const name of ["Open the toy box", "Squeeze the teddy"])
    if (await page.getByRole("button", { name }).isVisible()) await page.getByRole("button", { name }).click();
  await noSidewaysScroll(page);
});

test("still works with reduced motion and missing files", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/floor.webp?*", (route) => route.abort());
  await page.route("**/gulp.mp3?*", (route) => route.abort());
  await page.goto("/");
  await expect(page.locator("#wake")).toBeVisible();
  await expect(page.locator("#loading")).toBeHidden();
  // Nothing flies or fades: the reply is there to read at once.
  await page.click("#wake");
  await page.fill("textarea", "tomorrow");
  await page.click("#feed");
  await expect(page.locator("#reply")).toHaveAttribute("data-said");
  await expect(page.locator("#reply > span").last()).toHaveCSS("opacity", "1");
  await expect(page.locator("#leftover")).toBeHidden();
});

test("the site can be shared, and the link has a picture", async ({ page, request }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (text: string) => void (document.documentElement.dataset.copied = text) },
    });
  });
  await page.goto("/");
  await expect(page.locator("#wake")).toBeVisible();
  await page.click("#share");
  const menu = page.locator("#shareMenu"),
    site = "https://worrymonster.bagels.io";
  for (const [name, start] of [
    ["Facebook", "https://www.facebook.com/sharer/"],
    ["X (Twitter)", "https://x.com/intent/post"],
    ["WhatsApp", "https://wa.me/"],
  ]) {
    const link = menu.getByRole("link", { name });
    await expect(link).toBeInViewport({ ratio: 1 });
    const href = (await link.getAttribute("href"))!;
    expect(href.startsWith(start)).toBe(true);
    expect(href).toContain(encodeURIComponent(site));
  }
  await menu.getByRole("button", { name: "Copy link" }).click();
  await expect(menu).toContainText("Copied!");
  await expect(page.locator("html")).toHaveAttribute("data-copied", site);
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await noSidewaysScroll(page);

  const picture = await page.locator('meta[property="og:image"]').getAttribute("content");
  const { pathname, search } = new URL(picture!);
  expect((await request.get(pathname + search)).headers()["content-type"]).toBe("image/jpeg");
});

test("the flags that do something say what, at once", async ({ page, isMobile }) => {
  await page.goto("/");
  await expect(page.locator("#wake")).toBeVisible();
  const tip = page.locator(".tip:visible");
  await expect(tip).toHaveCount(0);
  if (isMobile) {
    // Nothing hovers on a touch screen, and a tap mustn't leave one behind.
    await page.tap("#sound");
    await expect(page.locator("#sound")).toHaveAttribute("data-muted");
    await expect(tip).toHaveCount(0);
    return;
  }
  for (const [flag, text] of [
    ["#repo", "See his code on GitHub"],
    ["#sound", "Mute sound"],
    ["#share", "Share Worry Monster"],
  ]) {
    await page.hover(flag);
    await expect(tip).toHaveText(text);
    await expect(tip).toBeInViewport({ ratio: 1 });
  }
  await page.click("#share");
  await expect(page.locator("#shareMenu")).toBeVisible();
  await expect(tip).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.click("#sound");
  await expect(tip).toHaveText("Turn sound on");
});

test("the egg flag gives clues, one bubble at a time", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#wake")).toBeVisible();
  const clues = page.locator("#clues");
  await page.hover("#hints");
  await expect(clues).toBeInViewport({ ratio: 1 });
  await page.click("#hints");
  await page.hover("#help");
  await expect(page.locator("#about")).toBeInViewport({ ratio: 1 });
  await expect(clues).toBeHidden();
  await page.click("#hints");
  await expect(clues).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(clues).toBeHidden();
  await expect(page.locator("#repo")).toHaveAttribute("href", "https://github.com/bagels-io/worrymonster");
  await expect(page.locator("#repo")).toBeInViewport({ ratio: 1 });
  // The flags leave room for the count beside them, even with thousands eaten.
  await page.evaluate(() => (document.querySelector("#count")!.textContent = "88,888"));
  const right = await page.locator("#badge").evaluate((el) => el.getBoundingClientRect().right);
  expect(right).toBeLessThanOrEqual((await page.locator("#flags").boundingBox())!.x + 12);
  await noSidewaysScroll(page);
});
