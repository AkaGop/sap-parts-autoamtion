import { test, type Page } from "@playwright/test";
import { resolve } from "node:path";

const OUT = resolve(import.meta.dirname, "../../docs/screenshots/M5.1");
const setup = async (page: Page, theme: string, height = 900) => {
  await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
  await page.setViewportSize({ width: 1440, height });
};

test("M5.1 Ready-for-SAP queue (light)", async ({ page }) => {
  await setup(page, "light", 760);
  await page.goto("/#/sap");
  await page.getByTestId("sap-queue").waitFor({ timeout: 30_000 });
  await page.screenshot({ path: `${OUT}/01-queue.png`, animations: "disabled" });
});

test("M5.1 MM01 copy view (dark)", async ({ page }) => {
  await setup(page, "dark", 1400);
  await page.goto("/#/sap/SP-2026-00009");
  await page.getByTestId("copy-view").waitFor({ timeout: 30_000 });
  await page.screenshot({ path: `${OUT}/02-copy-view.png`, animations: "disabled" });
});
