import { defineConfig, devices } from "@playwright/test";

// Runs against a built app on this project's test port, started here unless one is
// already running:  npm run build && npm run test:e2e
// BASE_URL points it somewhere else. One worker: bagels-dev runs one headless browser at a time.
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
    launchOptions: { args: ["--enable-unsafe-swiftshader"] },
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
