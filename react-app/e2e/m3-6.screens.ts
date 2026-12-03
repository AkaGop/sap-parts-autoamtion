import { test, type Page } from "@playwright/test";
import { resolve } from "node:path";

const OUT = resolve(import.meta.dirname, "../../docs/screenshots/M3.6");
const setup = async (page: Page, theme: string) => {
  await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
  await page.setViewportSize({ width: 1440, height: 820 });
};

test("M3.6 duplicate warning in the form (light)", async ({ page }) => {
  await setup(page, "light");
  await page.goto("/#/parts/SP-2026-00003");
  await page.locator(".part-form").waitFor({ timeout: 30_000 });
  await page.getByLabel("Description EN *").fill("Pneumatic cylinder DSBC-32");
  await page.getByLabel("Manufacturer part number *").fill("DSBC 32 100 PPVA N3");
  await page.getByTestId("part-duplicates").waitFor();
  await page.locator(".page-head").scrollIntoViewIfNeeded();
  await page.evaluate(() => document.querySelectorAll("*").forEach((e) => e.scrollTop && (e.scrollTop = 0)));
  await page.screenshot({ path: `${OUT}/01-form-duplicates.png`, animations: "disabled" });
});

test("M3.6 duplicate flags in the parts list (dark)", async ({ page }) => {
  await setup(page, "dark");
  await page.goto("/#/parts/SP-2026-00003");
  await page.locator(".part-form").waitFor({ timeout: 30_000 });
  await page.getByLabel("Manufacturer part number *").fill("DSBC-32-100-PPVA-N3");
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByText("“Pressure regulator AW20” saved").waitFor();
  await page.goto("/#/parts");
  await page.locator("table.parts-grid tbody tr[data-row]").first().waitFor({ timeout: 30_000 });
  await page.getByRole("img", { name: "Possible duplicate of Pneumatic cylinder DSBC-32-100" }).hover();
  await page.screenshot({ path: `${OUT}/02-list-flags.png`, animations: "disabled" });
});
