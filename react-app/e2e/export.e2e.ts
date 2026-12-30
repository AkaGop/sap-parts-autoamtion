import { expect, type Page } from "@playwright/test";
import { test } from "./start-data";
import { en } from "../src/i18n/en";

const ready = (page: Page) =>
  page.locator("table.ref-grid tbody tr[data-row]").first().waitFor({ timeout: 30_000 });

for (const [tab, file, rows] of [
  ["toolLines", "Tool_lines.xlsx", 115],
  ["suppliers", "Supplier_Master_List.xlsx", 3552],
  ["exchangeRates", "exchange_rates.txt", 3],
] as const)
  test(`${tab}: export, then import the same file = nothing to import`, async ({ page }) => {
    await page.goto(`/#/reference/${tab}`);
    await ready(page);
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: en["ref.export"] }).click(),
    ]);
    expect(download.suggestedFilename()).toBe(file);
    await expect(page.getByText(`${rows} rows exported to ${file}`)).toBeVisible();
    const path = await download.path();
    await page.getByRole("button", { name: en["ref.import"] }).click();
    await page.getByRole("dialog").locator('input[type="file"]').setInputFiles(path);
    await expect(page.getByRole("dialog").getByTestId("import-preview")).toContainText(`${rows} unchanged`);
    await expect(page.getByRole("dialog").getByText(en["imp.nothing"])).toBeVisible();
  });

test("everybody can export (Requester)", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sap.actAs", "requester@example.invalid"));
  await page.goto("/#/reference/classes");
  await ready(page);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: en["ref.export"] }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("Material_Code.xlsx");
});
