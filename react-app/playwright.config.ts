import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.PORT ?? 5175);

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  reporter: [["list"]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    ...devices["Desktop Chrome"],
    // containers (Codespace, CI) have a 64 MB /dev/shm - Chromium crashes on big pages without this
    launchOptions: { args: ["--disable-dev-shm-usage"] },
  },
  projects: [
    { name: "e2e", testMatch: /.*\.e2e\.ts/ },
    {
      name: "screenshots",
      testMatch: /.*\.screens\.ts/,
      use: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
    },
  ],
  webServer: {
    command: `npx webpack serve --config webpack.config.cjs --mode development --port ${PORT}`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
