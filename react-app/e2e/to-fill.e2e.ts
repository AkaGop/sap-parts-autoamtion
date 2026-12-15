/** M9.1 To-fill Excel (decision 84): off by default; on: download the ticked To fill parts, fill, drop back. */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import ExcelJS from "exceljs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { FILL_COLUMNS, TO_FILL_SHEET } from "../src/domain/to-fill";
import { SAMPLES } from "./quote-drop";

/** The columns differ per file (only what is missing, decision 86): find a column by its header. */
const colsIn = (ws: ExcelJS.Worksheet) => (key: string) => {
  const head = FILL_COLUMNS.find((c) => c.key === key)!.head;
  for (let c = 1; c <= ws.columnCount; c++)
    if (String(ws.getCell(1, c).value).replace(/ \*$/, "") === head) return c;
  throw new Error(`no column ${head}`);
};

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

test("Excel workflow: Download Excel again for the 5 To fill parts, fill one field and change one, step 2, pick, save", async ({
  page,
}) => {
  await switchOn(page);
  await openToFill(page);
  // the list is for reading in the Excel workflow: no New part, no ticking
  await expect(page.getByTestId("excel-steps")).toBeVisible();
  await expect(page.getByRole("button", { name: "New part" })).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: "Select M12 Inductive Sensor", exact: true })).toHaveCount(
    0,
  );
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download Excel again (5)" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^To_fill_.*\d{4}-\d{2}-\d{2}\.xlsx$/);
  const path = join(tmpdir(), `e2e-${Date.now()}-${file.suggestedFilename()}`);
  await file.saveAs(path);

  // a person fills the file in Excel
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path);
  const ws = wb.getWorksheet(TO_FILL_SHEET)!;
  const colOf = colsIn(ws);
  expect(ws.rowCount).toBe(6);
  // only the missing columns (decision 86): no MOQ (all 5 have one), no Source / Manufacturer name
  const heads = Array.from({ length: ws.columnCount }, (_, i) => String(ws.getCell(1, i + 1).value));
  expect(heads).not.toContain("MOQ (min. order qty)");
  expect(heads).not.toContain("Manufacturer name");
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
  await expect(preview.locator("tbody tr")).toHaveCount(5);
  // the sensor has a reorder point in the app already: a conflict, the app value stays unless ticked
  await expect(page.getByTestId("to-fill-conflict").filter({ hasText: "Reorder point" })).toContainText(
    "Excel has “3”",
  );
  await expect(preview).toContainText("German text confirmed");
  const conflict = page.getByTestId("to-fill-conflict").filter({ hasText: "Pneumatic" });
  await expect(conflict).toContainText("Excel has “Pneumatic cylinder 32x100”");
  await conflict.getByRole("checkbox").check();
  await page.getByRole("button", { name: /^Save (5 part|and download)/ }).click();
  const result = page.getByTestId("to-fill-result");
  await expect(result).toBeVisible();
  await expect(result).toContainText("saved in To fill");
  await page.getByRole("button", { name: "Close" }).first().click();
  await expect(page.locator("table.parts-grid").getByText("Pneumatic cylinder 32x100")).toBeVisible();
});

test("Excel workflow: drop a supplier PDF on Parts, pick lines, the To-fill Excel is named after supplier and quote", async ({
  page,
}) => {
  await switchOn(page);
  await openToFill(page);
  await page.locator("#parts-pdf-file").setInputFiles(resolve(SAMPLES, "Stepan offer 16621-1.pdf"));
  const pick = page.getByTestId("quote-lines-pick");
  await expect(pick).toBeVisible({ timeout: 60_000 });
  const boxes = pick.locator("tbody input[type=checkbox]:not([disabled])");
  const n = await boxes.count();
  expect(n).toBeGreaterThan(0);
  // all lines are ticked; untick all, then tick the first only
  await page.getByRole("checkbox", { name: "Select all lines" }).uncheck();
  await boxes.first().check();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save Excel to fill (1)" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^To_fill_Stepan_16621-1_\d{4}-\d{2}-\d{2}\.xlsx$/);
  await expect(page.getByText(/Excel to fill saved: .*\(1 part\(s\)\)/)).toBeVisible();
});

test("the same PDF dropped again: the Excel for the parts not filled yet, no second quote, no internal ids", async ({
  page,
}) => {
  await switchOn(page);
  await openToFill(page);
  const drop = async () => {
    await page.locator("#parts-pdf-file").setInputFiles(resolve(SAMPLES, "Stepan offer 16621-1.pdf"));
    await expect(page.getByTestId("quote-lines-pick")).toBeVisible({ timeout: 60_000 });
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: /^Save Excel to fill/ }).click();
    const path = join(tmpdir(), `e2e-again-${Date.now()}.xlsx`);
    await (await download).saveAs(path);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(path);
    await expect(page.getByTestId("quote-lines-pick")).toHaveCount(0);
    return wb.getWorksheet(TO_FILL_SHEET)!.rowCount - 1;
  };
  const first = await drop();
  const all = page.getByRole("tab", { name: /^All/ });
  const before = await all.textContent();
  const second = await drop();
  expect(first).toBeGreaterThan(0);
  expect(second).toBe(first);
  await expect(all).toHaveText(before!);
  await expect(page.getByText(/SP-\d{4}/)).toHaveCount(0);
  await page.goto("/#/quotes");
  await expect(page.getByTestId("quotes-table").locator("tbody tr")).toHaveCount(1);
});

test("Excel workflow: on a quote page the button saves the Excel to fill instead of only creating parts", async ({
  page,
}) => {
  await switchOn(page);
  await page.goto("/#/quotes");
  await page.getByTestId("quote-drop").waitFor({ timeout: 30_000 });
  await page
    .locator("#quote-file")
    .setInputFiles(resolve(SAMPLES, "synthetic/Hirata Quote for Magazine Parts List.pdf"));
  await page.getByTestId("quote-lines").waitFor({ timeout: 30_000 });
  await page.getByRole("checkbox", { name: "Tick pos. 01" }).check();
  await expect(page.getByRole("button", { name: "Create parts (1)" })).toHaveCount(0);
  await page.getByRole("button", { name: "Save Excel to fill (1)" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("dialog").getByRole("button", { name: "Save Excel to fill (1 line(s))" }).click();
  expect((await download).suggestedFilename()).toMatch(/^To_fill_Hirata.*\.xlsx$/);
  await expect(page.getByText(/Excel to fill saved: .*\(1 part\(s\)\)/)).toBeVisible();
});

test("Excel workflow: the menu has SAP Monitor; step 3 opens it", async ({ page }) => {
  await switchOn(page);
  await openToFill(page);
  const nav = page.getByRole("navigation", { name: /main/i });
  await expect(nav.locator(".nav-item")).toHaveText([
    "Dashboard",
    "Quotes",
    "Parts",
    "SAP Monitor",
    "Settings",
  ]);
  await page.getByTestId("open-monitor").click();
  await expect(page.getByRole("heading", { name: "SAP Monitor", level: 1 })).toBeVisible();
});

test("Excel workflow: no Ready for check, also when the approval step is on; its old parts can go to SAP", async ({
  page,
}) => {
  await page.goto("/#/settings/workflow");
  await page.getByRole("switch", { name: "Approval step" }).click({ timeout: 30_000 });
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Settings saved (1)")).toBeVisible();
  await openToFill(page);
  await expect(page.getByRole("tab", { name: /^Ready for check/ })).toBeVisible();
  await switchOn(page);
  await openToFill(page);
  await expect(page.getByTestId("excel-steps")).toBeVisible();
  await expect(page.getByRole("tab", { name: /^To fill/ })).toBeVisible();
  await expect(page.getByRole("tab", { name: /^Ready for check/ })).toHaveCount(0);
  await page.getByRole("tab", { name: /^All/ }).click();
  await expect(page.locator("table.parts-grid")).not.toContainText("Ready for check");
});

test("Excel workflow: the filled Excel of a complete part saves the SAP file at once (P50 warning before)", async ({
  page,
}) => {
  await switchOn(page);
  await openToFill(page);
  const again = page.waitForEvent("download");
  await page.getByTestId("to-fill-download").click();
  const path = join(tmpdir(), `e2e-full-${Date.now()}.xlsx`);
  await (await again).saveAs(path);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path);
  const ws = wb.getWorksheet(TO_FILL_SHEET)!;
  const colOf = colsIn(ws);
  // a person fills every empty cell of the sensor
  const VALUES: Record<string, string | number> = {
    part_category: "New part",
    class_name: String(wb.getWorksheet("Classes")!.getCell("A2").value),
    material_group: String(wb.getWorksheet("Material groups")!.getCell("A2").value),
    use_for: "N/A",
    manufacturer_no: String(wb.getWorksheet("Suppliers")!.getCell("A2").value),
    de_ok: "Y",
    desc_de: "Induktiver Sensor M12",
    reorder_point: 2,
    max_stock: 5,
    price: 10,
    moq: 1,
    delivery_time: 10,
  };
  let row = 0;
  for (let i = 2; i <= ws.rowCount; i++)
    if (String(ws.getCell(i, colOf("desc_en")).value).startsWith("M12 Inductive Sensor")) row = i;
  for (const c of FILL_COLUMNS) {
    let col = 0;
    try {
      col = colOf(c.key);
    } catch {
      continue; // not missing anywhere
    }
    const cell = ws.getCell(row, col);
    if ((cell.value === null || cell.value === "") && VALUES[c.key] !== undefined)
      cell.value = VALUES[c.key]!;
  }
  // only this part in the file
  for (let i = ws.rowCount; i >= 2; i--) if (i !== row) ws.spliceRows(i, 1);
  const filled = join(tmpdir(), `e2e-full-filled-${Date.now()}.xlsx`);
  await wb.xlsx.writeFile(filled);

  await page.locator("#to-fill-file").setInputFiles(filled);
  const preview = page.getByTestId("to-fill-preview");
  await expect(preview).toContainText("Complete - goes into the SAP file", { timeout: 30_000 });
  await expect(page.getByTestId("to-fill-sap-note")).toContainText("P50 is the real SAP system");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save and download SAP file" }).click();
  const name = (await download).suggestedFilename();
  expect(name).toMatch(/^SAP_request_\d{4}-\d{2}-\d{2}_\d{4}_P50\.txt$/);
  await expect(page.getByTestId("sap-files")).toContainText(name);
  await page.getByTestId("sap-files").getByRole("link", { name: "Open SAP Monitor" }).click();
  await expect(page.getByTestId("monitor-waiting")).toContainText("2"); // one is in the sample data
  await expect(page.getByTestId("monitor-list")).toContainText("M12 Inductive Sensor");
});

test("Reference data is a tab of Settings; the old link opens it", async ({ page }) => {
  await page.goto("/#/reference/toolLines");
  await expect(page).toHaveURL(/#\/settings\/reference\/toolLines$/);
  await expect(page.getByRole("tab", { name: "Reference data" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("navigation", { name: /main/i }).locator(".nav-item")).not.toContainText([
    "Reference data",
  ]);
});

for (const theme of ["dark", "light", "hc"])
  test(`Excel steps: three equal boxes, click anywhere opens the file choice, accessible (${theme})`, async ({
    page,
  }) => {
    await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
    await switchOn(page);
    await openToFill(page);
    const acts = page.locator(".excel-step-act");
    await expect(acts).toHaveCount(3);
    const boxes = await acts.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()));
    expect(new Set(boxes.map((b) => `${Math.round(b.top)}/${Math.round(b.height)}`)).size).toBe(1);
    const chooser = page.waitForEvent("filechooser");
    await page.getByTestId("parts-pdf-drop").click({ position: { x: 8, y: 8 } });
    await chooser;
    const found = await new AxeBuilder({ page }).include(".excel-steps").analyze();
    expect(found.violations.filter((v) => ["serious", "critical"].includes(v.impact ?? ""))).toEqual([]);
  });

test("Excel steps: without the right Create in SAP, step 3 says so", async ({ page }) => {
  await switchOn(page);
  await page.goto("/#/settings/roles");
  await page.locator("table.rights-grid").waitFor({ timeout: 30_000 });
  await page.getByRole("checkbox", { name: "Create in SAP (SAP script / robot) - Admin" }).uncheck();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Rights saved for 1 role(s)")).toBeVisible();
  await openToFill(page);
  await expect(page.getByRole("button", { name: /Create SAP file/ })).toHaveCount(0);
  await expect(page.getByTestId("excel-steps")).toContainText(
    "Your role does not have the right “Create in SAP (SAP script / robot)”",
  );
});
