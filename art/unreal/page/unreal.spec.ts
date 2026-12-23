import { expect, test } from "@playwright/test";

test("the realistic mockup: wake him, get real help for a serious worry, and feed him an everyday one", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  // A worry's words never leave the browser, and this page leaves the total alone.
  const sent: string[] = [];
  page.on("request", (r) => r.method() !== "GET" && sent.push(r.url()));
  await page.goto("/unreal");
  await page.getByRole("button", { name: "Tap to wake him" }).click();

  const worry = page.getByRole("textbox", { name: "Your worry" });
  await worry.fill("I want to hurt myself");
  await page.getByRole("button", { name: "Feed him" }).click();
  await expect(page.getByRole("link", { name: "Find a helpline" })).toBeVisible();
  await page.getByRole("button", { name: "Back" }).click();

  await worry.fill("tomorrow");
  await page.getByRole("button", { name: "Feed him" }).click();
  await page.getByRole("button", { name: "Another worry" }).click();
  await expect(worry).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  expect(sent).toEqual([]);
  expect(errors).toEqual([]);
});
