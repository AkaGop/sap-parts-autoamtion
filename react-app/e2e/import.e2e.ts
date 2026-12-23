import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { test } from "./start-data";
import { resolve } from "node:path";
import { en } from "../src/i18n/en";

const REF = resolve(import.meta.dirname, "../../samples/reference");
const ready = (page: Page) =>
  page.locator("table.ref-grid tbody tr[data-row]").first().waitFor({ timeout: 30_000 });
const openImport = async (page: Page, tab: string) => {
  await page.goto(`/#/reference/${tab}`);
  await ready(page);
  await page.getByRole("button", { name: en["ref.import"] }).click();
  return page.getByRole("dialog");
};
const fileInput = (page: Page) => page.getByRole("dialog").locator('input[type="file"]');

test("import the real Material_Code.xlsx: nothing to change", async ({ page }) => {
  const dlg = await openImport(page, "classes");
  await fileInput(page).setInputFiles(resolve(REF, "Material_Code.xlsx"));
  await expect(dlg.getByTestId("import-preview")).toContainText("289 unchanged");
  await expect(dlg.getByText(en["imp.nothing"])).toBeVisible();
  await expect(dlg.getByRole("button", { name: /^Import \d/ })).toHaveCount(0);
});

test("import exchange rates: preview, keep missing rows, apply, audit entry", async ({ page }) => {
  const dlg = await openImport(page, "exchangeRates");
  await fileInput(page).setInputFiles({
    name: "exchange_rates.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("# new rates\nUSD=0.95\nGBP=1.17\n"),
  });
  const preview = dlg.getByTestId("import-preview");
  await expect(preview).toContainText("1 new");
  await expect(preview).toContainText("1 changed");
  await expect(preview).toContainText("2 not in the file");
  await expect(preview).toContainText("1 unit = x EUR: 0.92 → 0.95");
  await dlg.getByRole("checkbox", { name: "Delete these 2 row(s) from the list" }).uncheck();
  await dlg.getByRole("button", { name: "Import 2 change(s)" }).click();
  await expect(page.getByText("Imported: 1 new, 1 changed, 0 deleted")).toBeVisible();
  await expect(page.getByTestId("ref-count")).toHaveText("4 of 4");
  await expect(page.locator('tr[data-row="USD"]')).toContainText("0.95");
  await page.goto("/#/settings/audit");
  await expect(
    page.getByText(/Imported exchange_rates\.txt: 1 new, 1 changed, 0 deleted, 0 unchanged/),
  ).toBeVisible({
    timeout: 30_000,
  });
});

test("a file with problems cannot be imported; the wrong file is named", async ({ page }) => {
  const dlg = await openImport(page, "exchangeRates");
  await fileInput(page).setInputFiles({
    name: "rates.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("EUR=1\nUSD=0\n"),
  });
  await expect(dlg.getByRole("alert")).toContainText("Row 2: EUR is the base currency");
  await expect(dlg.getByRole("alert")).toContainText("Row 3: The rate must be more than 0");
  await expect(dlg.getByRole("button", { name: /^Import \d/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  const dlg2 = await openImport(page, "classes");
  await fileInput(page).setInputFiles(resolve(REF, "Tool_lines.xlsx"));
  await expect(dlg2.getByRole("alert")).toContainText("Tool_lines.xlsx cannot be read as Material_Code.xlsx");
});

test("only people with the import right see Import", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sap.actAs", "key.user@example.invalid"));
  await page.goto("/#/reference/classes");
  await ready(page);
  await expect(page.getByRole("button", { name: en["ref.add"], exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: en["ref.import"] })).toHaveCount(0);
});

test("import dialog with a preview passes axe", async ({ page }) => {
  await openImport(page, "exchangeRates");
  await fileInput(page).setInputFiles({
    name: "r.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("USD=0.95\nGBP=1.2"),
  });
  await page.getByTestId("import-preview").waitFor();
  // colours are measured when the dialog has faded in
  await page
    .locator("dialog")
    .evaluate((d) => Promise.all(d.getAnimations({ subtree: true }).map((a) => a.finished)));
  expect((await new AxeBuilder({ page }).include("dialog").analyze()).violations).toEqual([]);
});
