import { test } from "@playwright/test";
import { resolve } from "node:path";

const OUT = resolve(import.meta.dirname, "../../docs/screenshots/M3.1");
const ready = (page: import("@playwright/test").Page) =>
  page.locator("table.parts-grid tbody tr[data-row]").first().waitFor({ timeout: 30_000 });

test("M3.1 parts list (dark)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("sap.theme", "dark"));
  await page.goto("/#/parts");
  await ready(page);
  await page.screenshot({ path: `${OUT}/01-parts-list.png`, animations: "disabled" });
});

test("M3.1 column chooser (light)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("sap.theme", "light"));
  await page.goto("/#/parts");
  await ready(page);
  await page.getByRole("tab", { name: /^Ready for check/ }).click();
  await page.getByText(/^Columns \(/).click();
  await page.screenshot({ path: `${OUT}/02-columns.png`, animations: "disabled" });
});

test("M3.1 new part dialog (copper)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("sap.theme", "copper"));
  await page.goto("/#/parts");
  await ready(page);
  await page.getByRole("button", { name: "New part" }).click();
  await page.getByRole("dialog").getByLabel("Description EN *").fill("Vacuum gauge VSP 3000");
  await page.screenshot({ path: `${OUT}/03-new-part.png`, animations: "disabled" });
});
