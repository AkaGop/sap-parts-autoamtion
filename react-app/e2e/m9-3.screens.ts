/**
 * M9.3 Excel workflow (decision 86): the switch, the four steps on the Parts page, the quote page button
 * "Download To-fill Excel", the preview of the filled file and the result. (Replaces the M9.1 shots.)
 */
import { test, type Page } from "@playwright/test";
import ExcelJS from "exceljs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { FILL_COLUMNS, TO_FILL_SHEET } from "../src/domain/to-fill";

test.setTimeout(120_000);
const OUT = resolve(import.meta.dirname, "../../docs/screenshots/M9.3");
/** The columns differ per file (only what is missing, decision 86): find a column by its header. */
const colsIn = (ws: ExcelJS.Worksheet) => (key: string) => {
  const head = FILL_COLUMNS.find((c) => c.key === key)!.head;
  for (let c = 1; c <= ws.columnCount; c++)
    if (String(ws.getCell(1, c).value).replace(/ \*$/, "") === head) return c;
  throw new Error(`no column ${head}`);
};
const setup = async (page: Page, theme: string) => {
  await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
  await page.setViewportSize({ width: 1440, height: 900 });
};
const dismissToasts = async (page: Page) => {
  const dismiss = page.getByRole("button", { name: "Dismiss" });
  while ((await dismiss.count()) > 0) await dismiss.first().click();
};
const shot = async (page: Page, name: string, dismiss = true) => {
  if (dismiss) await dismissToasts(page);
  await page.mouse.move(0, 0);
  return page.screenshot({ path: `${OUT}/${name}.png`, animations: "disabled" });
};

test("M9.3 Excel workflow: switch, steps, quote button, preview, result (light)", async ({ page }) => {
  await setup(page, "light");
  await page.goto("/#/settings/workflow");
  await page.locator(".setting-row").first().waitFor({ timeout: 30_000 });
  await page.getByRole("switch", { name: "To-fill Excel" }).click();
  await shot(page, "01-setting");
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByText("Settings saved (1)").waitFor();

  await page.goto("/#/parts");
  await page.locator("table.parts-grid tbody tr[data-row]").first().waitFor({ timeout: 30_000 });
  await page.getByTestId("excel-steps").waitFor();
  await shot(page, "02-parts-steps");

  const download = page.waitForEvent("download");
  await page.getByTestId("to-fill-download").click();
  const path = join(tmpdir(), `shot-${Date.now()}.xlsx`);
  await (await download).saveAs(path);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path);
  const ws = wb.getWorksheet(TO_FILL_SHEET)!;
  const colOf = colsIn(ws);
  for (let r = 2; r <= ws.rowCount; r++) {
    const d = String(ws.getCell(r, colOf("desc_en")).value);
    if (d.startsWith("M12")) {
      ws.getCell(r, colOf("de_ok")).value = "Y";
      ws.getCell(r, colOf("filled_by")).value = "Anna";
    } else ws.getCell(r, colOf("desc_en")).value = "Pneumatic cylinder 32x100";
  }
  const filled = join(tmpdir(), `shot-filled-${Date.now()}.xlsx`);
  await wb.xlsx.writeFile(filled);
  await dismissToasts(page);
  await page.locator("#to-fill-file").setInputFiles(filled);
  await page.getByTestId("to-fill-preview").waitFor({ timeout: 30_000 });
  await shot(page, "04-preview", false);
  await page.getByRole("button", { name: /^Save (5 part|and download)/ }).click();
  await page.getByTestId("to-fill-result").waitFor();
  await shot(page, "05-result", false);

  // a quote page: the button downloads the To-fill Excel of the ticked lines
  await page.goto("/#/quotes");
  await page.getByTestId("quote-drop").waitFor({ timeout: 30_000 });
  await page
    .locator("#quote-file")
    .setInputFiles(
      resolve(import.meta.dirname, "../../samples/quotes/synthetic/Hirata Quote for Magazine Parts List.pdf"),
    );
  await page.getByTestId("quote-lines").waitFor({ timeout: 30_000 });
  await page.getByRole("checkbox", { name: "Tick pos. 01" }).check();
  await page.getByRole("checkbox", { name: "Tick pos. 02" }).check();
  await shot(page, "03-quote-button");
});
