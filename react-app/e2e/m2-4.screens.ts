import { test } from "@playwright/test";
import { resolve } from "node:path";

const OUT = resolve(import.meta.dirname, "../test-results/screenshots/M2.4");

test("M2.4 export button + toast (light)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("sap.theme", "light"));
  await page.goto("/#/reference/materialGroups");
  await page.locator("table.ref-grid tbody tr[data-row]").first().waitFor({ timeout: 30_000 });
  await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export to Excel" }).click(),
  ]);
  await page.getByText(/rows exported to/).waitFor();
  await page.screenshot({ path: `${OUT}/01-export.png`, animations: "disabled" });
});
