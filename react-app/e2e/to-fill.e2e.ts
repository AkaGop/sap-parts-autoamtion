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

test("Excel workflow: step 2 downloads the 5 To fill parts, fill one field and change one, step 3, pick, save", async ({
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
  await page.getByRole("button", { name: "5 part(s) to fill Download To-fill Excel" }).click();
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
  await page.getByRole("button", { name: "Save 5 part(s)" }).click();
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
  await page.getByRole("button", { name: "Create 1 part(s) and download To-fill Excel" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^To_fill_Stepan_16621-1_\d{4}-\d{2}-\d{2}\.xlsx$/);
  await expect(page.getByText(/1 part\(s\) created in To fill/)).toBeVisible();
});

test("Excel workflow: on a quote page the button downloads the To-fill Excel instead of only creating parts", async ({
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
  await page.getByRole("button", { name: "Download To-fill Excel (1)" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("dialog").getByRole("button", { name: "Download To-fill Excel (1 line(s))" }).click();
  expect((await download).suggestedFilename()).toMatch(/^To_fill_Hirata.*\.xlsx$/);
  await expect(page.getByText(/1 part\(s\) created in To fill/)).toBeVisible();
});

test("Excel workflow: the menu shows Dashboard, Quotes, Parts and Settings; step 4 has Create in SAP", async ({
  page,
}) => {
  await switchOn(page);
  await openToFill(page);
  const nav = page.getByRole("navigation", { name: /main/i });
  await expect(nav.locator(".nav-item")).toHaveText(["Dashboard", "Quotes", "Parts", "Settings"]);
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

for (const theme of ["dark", "light", "hc"])
  test(`Excel steps: four equal boxes, click anywhere opens the file choice, accessible (${theme})`, async ({
    page,
  }) => {
    await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
    await switchOn(page);
    await openToFill(page);
    const acts = page.locator(".excel-step-act");
    await expect(acts).toHaveCount(4);
    const boxes = await acts.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()));
    expect(new Set(boxes.map((b) => `${Math.round(b.top)}/${Math.round(b.height)}`)).size).toBe(1);
    const chooser = page.waitForEvent("filechooser");
    await page.getByTestId("parts-pdf-drop").click({ position: { x: 8, y: 8 } });
    await chooser;
    const found = await new AxeBuilder({ page }).include(".excel-steps").analyze();
    expect(found.violations.filter((v) => ["serious", "critical"].includes(v.impact ?? ""))).toEqual([]);
  });

test("Excel steps: without the right Create in SAP, step 4 says so instead of staying empty", async ({
  page,
}) => {
  await switchOn(page);
  await page.goto("/#/settings/roles");
  await page.locator("table.rights-grid").waitFor({ timeout: 30_000 });
  await page.getByRole("checkbox", { name: "Create in SAP (SAP script / robot) - Admin" }).uncheck();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Rights saved for 1 role(s)")).toBeVisible();
  await openToFill(page);
  await expect(page.getByTestId("parts-sap-bar")).toHaveCount(0);
  await expect(page.getByTestId("excel-steps")).toContainText(
    "Your role does not have the right “Create in SAP (SAP script / robot)”",
  );
});
