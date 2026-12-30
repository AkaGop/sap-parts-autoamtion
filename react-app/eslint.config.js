import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import react from "eslint-plugin-react";
import jsxA11y from "eslint-plugin-jsx-a11y";

export default tseslint.config(
  {
    ignores: [
      "dist",
      "coverage",
      "node_modules",
      "test-results",
      "playwright-report",
      ".power",
      "src/generated",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    plugins: { "react-hooks": reactHooks },
    rules: { ...reactHooks.configs.recommended.rules },
  },
  {
    // A save that nobody waits for fails without a word: every promise is awaited, returned or marked with `void`.
    files: ["src/**/*.{ts,tsx}", "tests/**/*.{ts,tsx}"],
    languageOptions: { parserOptions: { projectService: true } },
    rules: {
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
      "@typescript-eslint/await-thenable": "error",
      // a new status, field type or outcome must be thought about at every switch, not fall into a default
      "@typescript-eslint/switch-exhaustiveness-check": "error",
    },
  },
  {
    // Usable with the keyboard and a screen reader; the browser tests (axe) check the finished pages.
    files: ["src/**/*.tsx"],
    ...jsxA11y.flatConfigs.recommended,
    rules: {
      ...jsxA11y.flatConfigs.recommended.rules,
      // used only for the first field of a dialog, where the focus belongs
      "jsx-a11y/no-autofocus": "off",
    },
  },
  {
    // No literal UI text in screens: every text comes from src/i18n/en.ts via t().
    files: ["src/**/*.tsx"],
    plugins: { react },
    rules: {
      "react/jsx-no-literals": [
        "error",
        { noStrings: true, allowedStrings: ["·", "-", "/"], ignoreProps: true },
      ],
    },
  },
  {
    files: ["**/*.cjs"],
    languageOptions: { globals: globals.node, sourceType: "commonjs" },
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
);
