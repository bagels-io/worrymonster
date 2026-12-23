import { defineConfig, devices } from "@playwright/test";
import { takeTurn } from "./scripts/browser-lock.mjs";
import { args } from "./scripts/browser.mjs";

// Runs against a built app on this project's test port, started here unless one is
// already running:  npm run build && npm run test:e2e
// BASE_URL points it somewhere else. One worker: bagels-dev runs one headless browser at a time.
//
// Runs from every worktree take turns. The wait is here, not in globalSetup, because Playwright starts
// or reuses the server before that: it would pick up the server of the run it is waiting for. Here it
// also comes before any timeout starts. The turn ends with this process.
if (!process.argv.includes("--list")) await takeTurn();

const port = Number(process.env.PORT ?? "3301");

export default defineConfig({
  testDir: "tests/e2e",
  workers: 1,
  reporter: [["list"]],
  // The 3D scene is drawn in software here, slowly when the machine is busy: allow for that, draw at
  // 1x, and keep pictures out of the traces.
  timeout: 240_000,
  expect: { timeout: 60_000 },
  use: {
    baseURL: process.env.BASE_URL ?? `http://localhost:${port}`,
    trace: { mode: "retain-on-failure", screenshots: false },
    launchOptions: { args },
    // page.route() doesn't see what a service worker fetches. offline.spec.ts turns it back on.
    serviceWorkers: "block",
  },
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: `npx next start -p ${port}`,
        url: `http://localhost:${port}/up`,
        reuseExistingServer: true,
        // A throwaway database, so tests never touch real data.
        env: { DATA_DIR: "test-results/data" },
      },
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"], browserName: "chromium", deviceScaleFactor: 1 } },
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
  ],
});
