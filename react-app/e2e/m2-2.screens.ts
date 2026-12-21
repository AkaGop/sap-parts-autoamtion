import { test } from "@playwright/test";
import { resolve } from "node:path";

const OUT = resolve(import.meta.dirname, "../test-results/screenshots/M2.2");
const ready = (page: import("@playwright/test").Page) =>
  page.locator("table.ref-grid tbody tr[data-row]").first().waitFor({ timeout: 30_000 });

test("M2.2 suppliers with find a supplier (dark)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("sap.theme", "dark"));
  await page.goto("/#/reference/suppliers");
  await ready(page);
  await page.getByLabel("Supplier name (as in the quote)").fill("omron");
  await page.screenshot({ path: `${OUT}/01-suppliers-find.png`, animations: "disabled" });
});

test("M2.2 glossary scrolled (light)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("sap.theme", "light"));
  await page.goto("/#/reference/glossary");
  await ready(page);
  await page.locator(".table-wrap").evaluate((el) => (el.scrollTop = 3000));
  await page.waitForTimeout(100);
  await page.screenshot({ path: `${OUT}/02-glossary.png`, animations: "disabled" });
});

test("M2.2 supplier aliases (copper)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("sap.theme", "copper"));
  await page.goto("/#/reference/supplierAliases");
  await ready(page);
  await page.screenshot({ path: `${OUT}/03-aliases.png`, animations: "disabled" });
});
