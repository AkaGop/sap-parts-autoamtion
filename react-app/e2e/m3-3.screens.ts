import type { Page } from "@playwright/test";
import { test } from "./sample-data";
import { resolve } from "node:path";

const OUT = resolve(import.meta.dirname, "../test-results/screenshots/M3.3");
const open = async (page: Page, id: string, theme: string) => {
  await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/#/parts/${id}`);
  await page.getByTestId("part-checks").waitFor({ timeout: 30_000 });
};

test("M3.3 German suggestion offered (dark)", async ({ page }) => {
  await open(page, "SP-2026-00002", "dark");
  await page.screenshot({ path: `${OUT}/01-de-suggestion.png`, animations: "disabled" });
});

test("M3.3 suggestion used, waiting for confirm (light)", async ({ page }) => {
  await open(page, "SP-2026-00002", "light");
  await page.getByTestId("desc_de-suggestion").getByRole("button").click();
  await page.screenshot({ path: `${OUT}/02-de-pending.png`, animations: "disabled" });
});

test("M3.3 English suggestion from a German supplier text (copper)", async ({ page }) => {
  await open(page, "SP-2026-00002", "copper");
  await page.getByLabel("Description DE *").fill("Edelstahl-Einschraubwinkel 360° schwenkbar");
  await page.getByLabel("Description EN *").fill("");
  await page.screenshot({ path: `${OUT}/03-en-suggestion.png`, animations: "disabled" });
});
