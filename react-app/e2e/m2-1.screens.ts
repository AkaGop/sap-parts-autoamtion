import { test } from "@playwright/test";
import { resolve } from "node:path";

const OUT = resolve(import.meta.dirname, "../test-results/screenshots/M2.1");
const ready = (page: import("@playwright/test").Page) =>
  page.locator("table.ref-grid tbody tr").first().waitFor({ timeout: 30_000 });

test("M2.1 classes (dark)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("sap.theme", "dark"));
  await page.goto("/#/reference/classes");
  await ready(page);
  await page.screenshot({ path: `${OUT}/01-classes.png`, animations: "disabled" });
  await page.getByRole("button", { name: /Edit ECL_B_27209190/ }).click();
  await page.screenshot({ path: `${OUT}/02-edit-class.png`, animations: "disabled" });
});

test("M2.1 tool lines with try Use for (light)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("sap.theme", "light"));
  await page.goto("/#/reference/toolLines");
  await ready(page);
  await page.getByLabel("Use for", { exact: true }).fill("dsm; Manual Basket Loader, ecp");
  await page.screenshot({ path: `${OUT}/03-tool-lines.png`, animations: "disabled" });
});

test("M2.1 CharMap + read-only (copper)", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("sap.theme", "copper");
    sessionStorage.setItem("sap.actAs", "requester@example.invalid");
  });
  await page.goto("/#/reference/charMap");
  await ready(page);
  await page.screenshot({ path: `${OUT}/04-charmap-read-only.png`, animations: "disabled" });
});
