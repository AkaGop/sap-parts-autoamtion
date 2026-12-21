import { test } from "@playwright/test";
import { resolve } from "node:path";

const OUT = resolve(import.meta.dirname, "../test-results/screenshots/M1.2");
const ready = (page: import("@playwright/test").Page) =>
  page.locator("table.profile-grid").first().waitFor({ timeout: 30_000 });

test("M1.2 SAP profile editor (dark)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("sap.theme", "dark"));
  await page.goto("/#/settings/sapProfile");
  await ready(page);
  await page.screenshot({ path: `${OUT}/01-sap-profile.png`, animations: "disabled" });
  await page.screenshot({ path: `${OUT}/02-sap-profile-full.png`, fullPage: true, animations: "disabled" });
});

test("M1.2 values to check + an invalid change (light)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("sap.theme", "light"));
  await page.goto("/#/settings/sapProfile");
  await ready(page);
  await page.getByRole("checkbox", { name: /Only values to check/ }).check();
  await page.getByLabel("storage_type", { exact: true }).fill("E2");
  await page.screenshot({ path: `${OUT}/03-check-filter-invalid-light.png`, animations: "disabled" });
});
