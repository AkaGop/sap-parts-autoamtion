import { test } from "@playwright/test";
import { resolve } from "node:path";

const OUT = resolve(import.meta.dirname, "../test-results/screenshots/M2.3");

test("M2.3 import preview (dark)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("sap.theme", "dark"));
  await page.goto("/#/reference/exchangeRates");
  await page.locator("table.ref-grid tbody tr[data-row]").first().waitFor({ timeout: 30_000 });
  await page.getByRole("button", { name: "Import from Excel" }).click();
  await page
    .getByRole("dialog")
    .locator('input[type="file"]')
    .setInputFiles({
      name: "exchange_rates.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("USD=0.95\nGBP=1.17\nJPY=0.0061\n"),
    });
  await page.getByTestId("import-preview").waitFor();
  await page.screenshot({ path: `${OUT}/01-import-preview.png`, animations: "disabled" });
});

test("M2.3 import problems (light)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("sap.theme", "light"));
  await page.goto("/#/reference/exchangeRates");
  await page.locator("table.ref-grid tbody tr[data-row]").first().waitFor({ timeout: 30_000 });
  await page.getByRole("button", { name: "Import from Excel" }).click();
  await page
    .getByRole("dialog")
    .locator('input[type="file"]')
    .setInputFiles({
      name: "rates.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("EUR=1\nUSD=0\nUSD=0.9\n"),
    });
  await page.getByTestId("import-preview").waitFor();
  await page.screenshot({ path: `${OUT}/02-import-problems.png`, animations: "disabled" });
});

test("M2.3 real Material_Code.xlsx unchanged (copper)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("sap.theme", "copper"));
  await page.goto("/#/reference/classes");
  await page.locator("table.ref-grid tbody tr[data-row]").first().waitFor({ timeout: 30_000 });
  await page.getByRole("button", { name: "Import from Excel" }).click();
  await page
    .getByRole("dialog")
    .locator('input[type="file"]')
    .setInputFiles(resolve(import.meta.dirname, "../../samples/reference/Material_Code.xlsx"));
  await page.getByTestId("import-preview").waitFor();
  await page.screenshot({ path: `${OUT}/03-import-unchanged.png`, animations: "disabled" });
});
