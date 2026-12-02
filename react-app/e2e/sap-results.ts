/** Helpers for the SAP results e2e tests: export P50 and fill the file as the Python tool would. */
import { expect, type Page } from "@playwright/test";
import ExcelJS from "exceljs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export async function exportP50(page: Page): Promise<string> {
  await page.goto("/#/sap");
  await page.getByTestId("sap-queue").locator("tbody tr").first().waitFor({ timeout: 30_000 });
  await page.getByRole("button", { name: "Export for SAP" }).click();
  const dlg = page.getByRole("dialog", { name: "Export for SAP" });
  await dlg.locator("#ex-system").selectOption("P50");
  await expect(dlg.getByTestId("export-parts").locator("li")).toHaveCount(2);
  const download = page.waitForEvent("download");
  await dlg.getByRole("button", { name: "Export 2 part(s)" }).click();
  const path = join(tmpdir(), `sap-export-${Date.now()}-${Math.random().toString(36).slice(2)}.xlsx`);
  await (await download).saveAs(path);
  await page.getByTestId("handover-parts").waitFor();
  return path;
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
    row.getCell(col("Processed at")).value = "2026-12-03 09:15";
  }
  const out = path.replace(/\.xlsx$/, "-results.xlsx");
  await wb.xlsx.writeFile(out);
  return out;
}
