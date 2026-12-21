import type { Page } from "@playwright/test";
import { test } from "./sample-data";
import { resolve } from "node:path";

const OUT = resolve(import.meta.dirname, "../test-results/screenshots/M3.2");
const open = async (page: Page, id: string, theme: string) => {
  await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.goto(`/#/parts/${id}`);
  await page.getByTestId("part-checks").waitFor({ timeout: 30_000 });
};

test("M3.2 part form with errors (dark)", async ({ page }) => {
  await open(page, "SP-2026-00004", "dark");
  await page.screenshot({ path: `${OUT}/01-form-errors.png`, fullPage: true, animations: "disabled" });
});

test("M3.2 part form, all checks passed (light)", async ({ page }) => {
  await open(page, "SP-2026-00006", "light");
  await page.screenshot({ path: `${OUT}/02-form-clean.png`, fullPage: true, animations: "disabled" });
});

test("M3.2 live checks with suggestions (copper)", async ({ page }) => {
  await open(page, "SP-2026-00002", "copper");
  await page.getByLabel("Class *").fill("cylinder");
  await page.getByLabel("Use for (lines) *").fill("dms; ecp");
  await page.getByLabel("SAP supplier / manufacturer no. *").fill("");
  await page.screenshot({ path: `${OUT}/03-live-checks.png`, fullPage: true, animations: "disabled" });
});

test("M3.2 created part is locked (dark)", async ({ page }) => {
  await open(page, "SP-2026-00010", "dark");
  await page.screenshot({ path: `${OUT}/04-locked.png`, animations: "disabled" });
});
