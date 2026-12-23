/**
 * M9.8 (decision 92): the one way of working, from the empty app: PDF, Excel, filled Excel with its preview on the
 * Parts page, text file, results, archive.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect } from "@playwright/test";
import { test } from "./start-data";
import ExcelJS from "exceljs";
import { TO_FILL_SHEET } from "../src/domain/to-fill";
import { colIn, fillExcel, HIRATA, openParts, pdfToExcel, saveFilled, STEPAN } from "./one-way";
import { fillResults } from "./sap-results";

const readSheet = async (path: string) => {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path);
  return { wb, ws: wb.getWorksheet(TO_FILL_SHEET)! };
};

test("the whole way: PDF, Excel, preview, text file, results, quote done, archive", async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openParts(page);
  await expect(page.getByText("No quote in work")).toBeVisible();
  // the parts table, its tabs, search and filters are gone
  await expect(page.locator("main").getByRole("tab")).toHaveCount(0);
  await expect(page.locator("main").getByRole("searchbox")).toHaveCount(0);

  const excel = await pdfToExcel(page, STEPAN);
  expect(excel.name).toMatch(/^To_fill_Stepan_16621-1_\d{4}-\d{2}-\d{2}\.xlsx$/);
  const row = page.getByTestId("quote-board").locator("tbody tr");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("1 to fill");

  // the preview is on the page, not in a window; nothing is saved yet
  const filled = await fillExcel(excel.path);
  await page.locator("#to-fill-file").setInputFiles(filled);
  await expect(page.getByTestId("to-fill-preview")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByTestId("fill-summary")).toContainText("1 of 1 part(s) complete");
  await expect(page.getByText("P50 is the real SAP system")).toBeVisible();
  await page.getByRole("button", { name: "Close without saving" }).click();
  await expect(row).toContainText("1 to fill");

  const text = await saveFilled(page, filled);
  expect(text.name).toMatch(/^SAP_request_\d{4}-\d{2}-\d{2}_\d{4}_P50\.txt$/);
  await expect(page.getByTestId("sap-files")).toContainText(text.name);
  await expect(row).toContainText("1 waiting for SAP");
  const again = page.waitForEvent("download");
  await row.getByRole("button", { name: "Text file again" }).click();
  expect((await again).suggestedFilename()).toBe(text.name);

  await page.getByTestId("open-monitor").click();
  await page
    .locator("#monitor-result-file")
    .setInputFiles(await fillResults(text.path, { 2: { matnr: "2490001", status: "OK" } }));
  await expect(page.getByTestId("quotes-finished")).toContainText(
    "Stepan GmbH · 16621-1: all parts are in SAP",
  );
  await page.goto("/#/parts");
  await expect(row).toContainText("Done");
  await row.getByRole("button", { name: "Archive" }).click();
  await expect(page.getByText("No quote in work")).toBeVisible();
  await page.goto("/#/quotes");
  await page.getByRole("radio", { name: "Archived (1)" }).check({ force: true });
  await page.getByRole("button", { name: "Bring back" }).click();
  await page.getByRole("radio", { name: "In work" }).check({ force: true });
  await expect(page.getByTestId("quotes-table").locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("main")).not.toContainText(/SP-\d{4}-|Q-\d{4}-|HO-\d{4}-/);
  expect(errors).toEqual([]);
});

test("a part not filled yet is kept, named and gets its Excel again; a different value is the user's choice", async ({
  page,
}) => {
  const excel = await pdfToExcel(page, HIRATA, { lines: 2, system: "C48" });
  const { wb, ws } = await readSheet(await fillExcel(excel.path, { leave: { 2: ["planned_deliv_time"] } }));
  // the description was right already: changing it in the Excel is a question, not a silent change
  ws.getCell(2, colIn(ws, "desc_en")).value = "Bottom Frame new";
  const path = excel.path.replace(".xlsx", "-changed.xlsx");
  await wb.xlsx.writeFile(path);
  await page.locator("#to-fill-file").setInputFiles(path);
  const preview = page.getByTestId("to-fill-preview");
  await expect(preview).toContainText("1 missing", { timeout: 30_000 });
  await expect(page.getByText("P50 is the real SAP system")).toHaveCount(0); // C48 is the test system
  const conflict = page.getByTestId("to-fill-conflict");
  await expect(conflict).toContainText("Excel has “Bottom Frame new”");
  await conflict.getByRole("checkbox").check();
  const text = page.waitForEvent("download");
  await page.getByTestId("to-fill-save").click();
  expect((await text).suggestedFilename()).toMatch(/_C48\.txt$/);
  const result = page.getByTestId("to-fill-result");
  await expect(result).toContainText("1 part(s) are saved but not complete");
  await expect(result).toContainText("Planned delivery time");
  const row = page.getByTestId("quote-board").locator("tbody tr");
  await expect(row).toContainText("1 to fill");
  await expect(row).toContainText("1 waiting for SAP");
  const again = page.waitForEvent("download");
  await row.getByRole("button", { name: "Excel again" }).click();
  expect((await readSheet((await (await again).path())!)).ws.rowCount).toBe(2);
});

test("a suggested class without its Y is not taken: the preview says so, the part page offers the classes", async ({
  page,
}) => {
  // the first two lines have no sure class, "Pad Cover" has one
  const excel = await pdfToExcel(page, HIRATA, { lines: 3, system: "C48" });
  const filled = await fillExcel(excel.path, { leave: { 3: ["class_ok"] } });
  const { ws } = await readSheet(filled);
  expect(String(ws.getCell(4, colIn(ws, "class_name")).value)).toContain("COVER (AT&S)");
  await page.locator("#to-fill-file").setInputFiles(filled);
  const preview = page.getByTestId("to-fill-preview");
  await expect(preview).toContainText("1 missing", { timeout: 30_000 });
  await expect(preview).toContainText("Suggested, not checked: COVER (AT&S)");
  await page.getByTestId("to-fill-save").click();
  await page.getByTestId("to-fill-result").locator(".issue-list").getByRole("link").click();
  const tips = page.getByTestId("class-tips");
  await expect(tips.getByRole("button").first()).toContainText("COVER (AT&S)");
  await tips.getByRole("button").first().click();
  await expect(page.getByLabel("Class *")).toHaveValue(/^ECL_B_\d{8}$/);
  await expect(tips).toHaveCount(0);
});

test("the same PDF dropped again: the Excel for the parts not filled yet, no second quote", async ({
  page,
}) => {
  const first = await readSheet((await pdfToExcel(page, STEPAN)).path);
  // every line has its part already: nothing to tick, no system to choose
  await page.locator("#parts-pdf-file").setInputFiles(STEPAN);
  await expect(page.getByTestId("quote-lines-pick")).toBeVisible({ timeout: 60_000 });
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /^Save Excel to fill/ }).click();
  const second = await readSheet((await (await download).path())!);
  expect(second.ws.rowCount).toBe(first.ws.rowCount);
  await expect(page.getByTestId("quote-board").locator("tbody tr")).toHaveCount(1);
  await expect(page.getByText(/SP-\d{4}/)).toHaveCount(0);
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
    await openParts(page);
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

test("without the rights the steps say so, and no text file is made", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sap.actAs", "requester@example.invalid"));
  const excel = await pdfToExcel(page, STEPAN);
  await page.locator("#to-fill-file").setInputFiles(await fillExcel(excel.path));
  await page.getByTestId("to-fill-save").click({ timeout: 30_000 });
  await expect(page.getByTestId("to-fill-result")).toContainText("Get the text file for the SAP script");
  await expect(page.getByTestId("quote-board")).toContainText("1 without text file");
});
