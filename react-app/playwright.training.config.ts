import { defineConfig, devices } from "@playwright/test";

/** The training app is a build of its own (APP_TRAINING), so it has its own port: `npm run e2e:training`. */
const PORT = Number(process.env.PORT ?? 5177);

export default defineConfig({
  testDir: "./e2e",
  testMatch: "training.training.ts",
  reporter: [["list"]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    ...devices["Desktop Chrome"],
    launchOptions: { args: ["--disable-dev-shm-usage"] },
  },
  webServer: {
    command: `npx webpack serve --config webpack.config.cjs --mode development --port ${PORT}`,
    env: { APP_TRAINING: "true", APP_DATA_BACKEND: "local" },
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
