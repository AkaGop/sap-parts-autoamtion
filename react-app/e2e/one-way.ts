/**
 * The one way of working (M9.8, decision 92), shared by the e2e tests and the screenshots:
 * supplier PDF -> Excel to fill -> filled Excel -> text file for the SAP script -> results file.
 */
import { expect, type Page } from "@playwright/test";
import ExcelJS from "exceljs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { FILL_COLUMNS, TO_FILL_SHEET } from "../src/domain/to-fill";
import { SAMPLES } from "./quote-drop";

export const STEPAN = resolve(SAMPLES, "Stepan offer 16621-1.pdf");
export const HIRATA = resolve(SAMPLES, "synthetic/Hirata Quote for Magazine Parts List.pdf");

const temp = (name: string) => join(tmpdir(), `${Date.now()}-${Math.random().toString(36).slice(2)}-${name}`);

/** The columns differ per file (only what is missing, decision 86): the column of a field, 0 when it is not there. */
export const colIn = (ws: ExcelJS.Worksheet, key: string): number => {
  const head = FILL_COLUMNS.find((c) => c.key === key)!.head;
  for (let c = 1; c <= ws.columnCount; c++)
    if (String(ws.getCell(1, c).value).replace(/ \*$/, "") === head) return c;
  return 0;
};

export async function openParts(page: Page) {
  await page.goto("/#/parts");
  await page.getByTestId("excel-steps").waitFor({ timeout: 30_000 });
}

/** Step 1: the PDF, only the first `lines` lines, the SAP system; returns the saved Excel. */
export async function pdfToExcel(page: Page, pdf: string, { lines = 1, system = "P50" } = {}) {
  await openParts(page);
  await page.locator("#parts-pdf-file").setInputFiles(pdf);
  const pick = page.getByTestId("quote-lines-pick");
  await expect(pick).toBeVisible({ timeout: 60_000 });
  await page.getByRole("checkbox", { name: "Select all lines" }).uncheck();
  const boxes = pick.locator("tbody input[type=checkbox]:not([disabled])");
  for (let i = 0; i < lines; i++) await boxes.nth(i).check();
  await page.getByRole("dialog").getByRole("combobox").selectOption(system);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: `Save Excel to fill (${lines})` }).click();
  const file = await download;
  const path = temp(file.suggestedFilename());
  await file.saveAs(path);
  return { path, name: file.suggestedFilename() };
}

/** A person fills every empty cell in Excel; `leave` fields stay empty, `set` overwrites. */
export async function fillExcel(
  path: string,
  { leave = {}, set = {} }: { leave?: Record<number, string[]>; set?: Record<string, string | number> } = {},
) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path);
  const ws = wb.getWorksheet(TO_FILL_SHEET)!;
  const first = (sheet: string) => String(wb.getWorksheet(sheet)!.getCell("A2").value);
  const values: Record<string, string | number> = {
    part_category: "New part",
    class_name: first("Classes"),
    material_group: first("Material groups"),
    use_for: "N/A",
    manufacturer_no: first("Suppliers"),
    de_ok: "Y",
    en_ok: "Y",
    class_ok: "Y",
    desc_de: "Ersatzteil",
    reorder_point: 2,
    price: 10,
    moq: 1,
    planned_deliv_time: 10,
    country_origin: "DE",
    ...set,
  };
  for (let r = 2; r <= ws.rowCount; r++)
    for (const [key, v] of Object.entries(values)) {
      const c = colIn(ws, key);
      if (!c || leave[r - 1]?.includes(key)) continue;
      const cell = ws.getCell(r, c);
      if (cell.value === null || cell.value === "" || key in set) cell.value = v;
    }
  const out = temp("filled.xlsx");
  await wb.xlsx.writeFile(out);
  return out;
}

/** Step 2: the filled Excel; saves it and returns the text files that were saved at once. */
export async function saveFilled(page: Page, filled: string): Promise<{ path: string; name: string }> {
  await page.locator("#to-fill-file").setInputFiles(filled);
  await expect(page.getByTestId("to-fill-preview")).toBeVisible({ timeout: 30_000 });
  const download = page.waitForEvent("download");
  await page.getByTestId("to-fill-save").click();
  const file = await download;
  const path = temp(file.suggestedFilename());
  await file.saveAs(path);
  return { path, name: file.suggestedFilename() };
}
