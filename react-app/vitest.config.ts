import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
    environment: "node",
    globals: true,
    setupFiles: ["tests/setup.ts"],
    coverage: {
      // `npm test` fails below 90 % (the user's decision); the other folders are covered by the browser tests
      provider: "v8",
      include: ["src/domain/**", "src/services/**"],
      reporter: ["text-summary", "json", "html"],
      thresholds: { lines: 90, statements: 90, functions: 90, branches: 90 },
    },
  },
});
