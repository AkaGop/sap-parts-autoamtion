/** M9.1 To-fill Excel (decision 84): off by default; on: download the ticked To fill parts, fill, drop back. */
import { expect, test, type Page } from "@playwright/test";
import ExcelJS from "exceljs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { FILL_COLUMNS, TO_FILL_SHEET } from "../src/domain/to-fill";
import { SAMPLES } from "./quote-drop";

const colOf = (key: string) => FILL_COLUMNS.findIndex((c) => c.key === key) + 1;

async function openToFill(page: Page) {
  await page.goto("/#/parts");
  await page.getByTestId("parts-count").waitFor({ timeout: 30_000 });
}

async function switchOn(page: Page) {
  await page.goto("/#/settings/workflow");
  await page.locator(".setting-row").first().waitFor({ timeout: 30_000 });
  await page.getByRole("switch", { name: "To-fill Excel" }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Settings saved (1)")).toBeVisible();
}

test("To-fill Excel is off at first: no download button, no drop box", async ({ page }) => {
  await openToFill(page);
  await page.getByRole("checkbox", { name: "Select M12 Inductive Sensor", exact: true }).check();
  await expect(page.getByRole("button", { name: /Submit selected/ })).toBeVisible();
  await expect(page.getByTestId("to-fill-download")).toHaveCount(0);
  await expect(page.getByTestId("to-fill-drop")).toHaveCount(0);
});

test("To-fill Excel on: download 2 parts, fill one field and change one, drop back, pick, save", async ({
  page,
}) => {
  await switchOn(page);
  await openToFill(page);
  await page.getByRole("checkbox", { name: "Select M12 Inductive Sensor", exact: true }).check();
  await page.getByRole("checkbox", { name: "Select Pneumatic cylinder DSBC-32-100", exact: true }).check();
  const download = page.waitForEvent("download");
  await page.getByTestId("to-fill-download").click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^To_fill_2_parts_\d{4}-\d{2}-\d{2}\.xlsx$/);
  const path = join(tmpdir(), `e2e-${Date.now()}-${file.suggestedFilename()}`);
  await file.saveAs(path);

  // a person fills the file in Excel
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path);
  const ws = wb.getWorksheet(TO_FILL_SHEET)!;
  expect(ws.rowCount).toBe(3);
  const rowOf = (desc: string) => {
    for (let r = 2; r <= ws.rowCount; r++)
      if (String(ws.getCell(r, colOf("desc_en")).value).startsWith(desc)) return r;
    throw new Error(desc);
  };
  const sensor = rowOf("M12 Inductive Sensor");
  ws.getCell(sensor, colOf("reorder_point")).value = 3;
  ws.getCell(sensor, colOf("de_ok")).value = "Y";
  ws.getCell(sensor, colOf("filled_by")).value = "Anna";
  ws.getCell(rowOf("Pneumatic cylinder"), colOf("desc_en")).value = "Pneumatic cylinder 32x100";
  const filled = join(tmpdir(), `e2e-filled-${Date.now()}.xlsx`);
  await wb.xlsx.writeFile(filled);

  await page.locator("#to-fill-file").setInputFiles(filled);
  const preview = page.getByTestId("to-fill-preview");
  await expect(preview).toBeVisible({ timeout: 30_000 });
  await expect(preview.locator("tbody tr")).toHaveCount(2);
  // the sensor has a reorder point in the app already: a conflict, the app value stays unless ticked
  await expect(page.getByTestId("to-fill-conflict").filter({ hasText: "Reorder point" })).toContainText(
    "Excel has “3”",
  );
  await expect(preview).toContainText("German text confirmed");
  const conflict = page.getByTestId("to-fill-conflict").filter({ hasText: "Pneumatic" });
  await expect(conflict).toContainText("Excel has “Pneumatic cylinder 32x100”");
  await conflict.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Save 2 part(s)" }).click();
  const result = page.getByTestId("to-fill-result");
  await expect(result).toBeVisible();
  await expect(result).toContainText("saved in To fill");
  await page.getByRole("button", { name: "Close" }).first().click();
  await expect(
    page.getByRole("checkbox", { name: "Select Pneumatic cylinder 32x100", exact: true }),
  ).toBeVisible();
});

test("Excel workflow: drop a supplier PDF on Parts, pick lines, the To-fill Excel is named after supplier and quote", async ({
  page,
}) => {
  await switchOn(page);
  await openToFill(page);
  await page.locator("#to-fill-file").setInputFiles(resolve(SAMPLES, "Stepan offer 16621-1.pdf"));
  const pick = page.getByTestId("quote-lines-pick");
  await expect(pick).toBeVisible({ timeout: 60_000 });
  const boxes = pick.locator("tbody input[type=checkbox]:not([disabled])");
  const n = await boxes.count();
  expect(n).toBeGreaterThan(0);
  // all lines are ticked; untick all, then tick the first only
  await page.getByRole("checkbox", { name: "Select all lines" }).uncheck();
  await boxes.first().check();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Create 1 part(s) and download To-fill Excel" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^To_fill_Stepan_16621-1_\d{4}-\d{2}-\d{2}\.xlsx$/);
  await expect(page.getByText(/1 part\(s\) created in To fill/)).toBeVisible();
});

test("Excel workflow: the menu shows Dashboard, Quotes, Parts and Settings; With SAP has Create in SAP", async ({
  page,
}) => {
  await switchOn(page);
  await openToFill(page);
  const nav = page.getByRole("navigation", { name: /main/i });
  await expect(nav.locator(".nav-item")).toHaveText(["Dashboard", "Quotes", "Parts", "Settings"]);
  await page.getByRole("tab", { name: /With SAP/ }).click();
  const bar = page.getByTestId("parts-sap-bar");
  await expect(bar.getByRole("button", { name: "Create in SAP" })).toBeVisible();
  await expect(bar.getByRole("link", { name: /SAP script/ })).toBeVisible();
  await expect(page.getByTestId("parts-result-drop")).toBeVisible();
});

test("Reference data is a tab of Settings; the old link opens it", async ({ page }) => {
  await page.goto("/#/reference/toolLines");
  await expect(page).toHaveURL(/#\/settings\/reference\/toolLines$/);
  await expect(page.getByRole("tab", { name: "Reference data" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("navigation", { name: /main/i }).locator(".nav-item")).not.toContainText([
    "Reference data",
  ]);
});
