import { defineConfig, devices } from "@playwright/test";

/** Smoke tests run against the production build, like the app Power Apps will host. Run `npm run build` first. */
const PORT = 5176;

export default defineConfig({
  testDir: "./e2e",
  testMatch: /.*\.smoke\.ts/,
  reporter: [["list"]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    ...devices["Desktop Chrome"],
    // containers (Codespace, CI) have a 64 MB /dev/shm - Chromium crashes on big pages without this
    launchOptions: { args: ["--disable-dev-shm-usage"] },
  },
  webServer: {
    command: `npx tsx tools/serve-dist.ts`,
    env: { PORT: String(PORT) },
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
