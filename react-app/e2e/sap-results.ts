/** Helpers for the SAP results e2e tests: export P50 and fill the file as the Python tool would. */
import { expect, type Page } from "@playwright/test";
import ExcelJS from "exceljs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export async function exportP50(page: Page): Promise<string> {
  await openSapTab(page, "To export");
  await page.getByRole("button", { name: "Export for SAP" }).click();
  const dlg = page.getByRole("dialog", { name: "Export for SAP" });
  await dlg.locator("#ex-system").selectOption("P50");
  await expect(dlg.getByTestId("export-parts").locator("li")).toHaveCount(2);
  const download = page.waitForEvent("download");
  await dlg.getByRole("button", { name: "Export 2 part(s)" }).click();
  const path = join(tmpdir(), `sap-export-${Date.now()}-${Math.random().toString(36).slice(2)}.xlsx`);
  await (await download).saveAs(path);
  await page.getByTestId("sap-waiting").waitFor();
  return path;
}

/** Open the SAP hand-over page on a tab ("To export", "Waiting for SAP number", "Done"). */
export async function openSapTab(page: Page, tab: string) {
  await page.goto("/#/sap");
  await page.getByRole("tab", { name: new RegExp(`^${tab}`) }).click({ timeout: 30_000 });
}

/** "YYYY-MM-DD HH:mm" (local time, as the Python tool writes it) one minute from now - always after the upload. */
function processedNow(): string {
  const d = new Date(Date.now() + 60_000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Write SAP results into rows (2 = first part) like Spare_Part_Creator does after MM01. */
export async function fillResults(
  path: string,
  rows: Record<number, { matnr?: string; status: string; message?: string }>,
): Promise<string> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path);
  const ws = wb.getWorksheet("Parts")!;
  const head = (ws.getRow(1).values as unknown[]).map((v) => String(v ?? ""));
  const col = (h: string) => head.indexOf(h);
  for (const [r, v] of Object.entries(rows)) {
    const row = ws.getRow(Number(r));
    if (v.matnr) {
      row.getCell(col("SAP Material No")).value = v.matnr;
      for (const h of ["Main record", "Val. type NEW", "Val. type UNV"]) row.getCell(col(h)).value = "OK";
    }
    row.getCell(col("Status")).value = v.status;
    row.getCell(col("Message")).value = v.message ?? null;
    row.getCell(col("Processed at")).value = processedNow();
  }
  const out = path.replace(/\.xlsx$/, "-results.xlsx");
  await wb.xlsx.writeFile(out);
  return out;
}
