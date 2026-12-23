import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "allow" });

test("he can be installed", async ({ page, request }) => {
  await page.goto("/");
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest.display).toBe("standalone");
  for (const { src } of manifest.icons) expect((await request.get(src)).headers()["content-type"]).toBe("image/png");
  expect((await request.get("/sw.js")).headers()["cache-control"]).toBe("no-cache");
  await expect(page.locator("#wake")).toBeVisible();
  // Chrome's offer, as it would make it.
  await page.evaluate(() =>
    dispatchEvent(
      Object.assign(new Event("beforeinstallprompt"), {
        prompt: async () => ({ outcome: "accepted" }),
      }),
    ),
  );
  await page.click("#keep");
  await page.locator("#keepMenu").getByRole("button", { name: "Install" }).click();
  await expect(page.locator("#keepMenu")).toContainText("Installed");
});

test("with everything downloaded he runs with no internet, voice too", async ({ page, context }) => {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  // Quicker to draw.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.locator("#wake")).toBeVisible();
  await page.click("#keep");
  const menu = page.locator("#keepMenu");
  await menu.getByRole("button", { name: "Download" }).click();
  await expect(menu).toContainText("Everything is downloaded", { timeout: 120_000 });

  // The browser's own cache doesn't count.
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.clearBrowserCache");
  // Left open, it keeps the page from hearing that it is offline.
  await cdp.detach();
  await context.setOffline(true);
  const failed: string[] = [];
  page.on("requestfailed", (r) => failed.push(new URL(r.url()).pathname));
  await page.reload();
  await expect(page.locator("#wake")).toBeVisible();
  expect(await page.locator("h1 img").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator("#badge")).not.toHaveAttribute("data-waiting");
  await page.click("#wake");
  await page.fill("textarea", "I want to hurt myself");
  await page.click("#feed");
  await expect(page.locator("#noInternet")).toBeVisible();
  await page.click("#back");

  // There is no microphone here, but it only gets as far as asking for one once the voice has loaded.
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      document.documentElement.dataset.asked = "";
      throw new DOMException("", "NotAllowedError");
    };
  });
  await page.click("#mic");
  await expect(page.locator("html")).toHaveAttribute("data-asked", { timeout: 120_000 });

  await page.fill("textarea", "tomorrow");
  await page.click("#feed");
  await expect(page.locator("#reply")).toHaveAttribute("data-said");
  expect(failed.filter((path) => path !== "/api/count")).toEqual([]);

  // Back online, the worry he ate joins everyone's total.
  const owed = () => page.evaluate(() => localStorage.getItem("owed"));
  await expect.poll(owed).toBe("1");
  await context.setOffline(false);
  await expect.poll(owed).toBe("0");
  expect(errors).toEqual([]);
});
