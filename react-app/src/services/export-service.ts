/** Write an export (reference-export.ts) as a styled .xlsx (exceljs) or text file, with an audit entry. */
import ExcelJS from "exceljs";
import { buildExport, type ExportOut } from "../domain/reference-export";
import type { RefEntity } from "../domain/reference-config";
import type { DataService } from "./data-service";

export const HEADER_FILL = "FF1F4E78";

export async function writeExport(out: ExportOut): Promise<Uint8Array> {
  if (out.kind === "text") return new TextEncoder().encode(out.text);
  const wb = new ExcelJS.Workbook();
  wb.creator = "SAP Parts Automation";
  wb.created = new Date(0); // same content -> same file
  for (const sh of out.sheets) {
    const ws = wb.addWorksheet(sh.name, { views: [{ state: "frozen", ySplit: 1 }] });
    ws.addRow(sh.header);
    for (const r of sh.rows) ws.addRow(r);
    ws.getRow(1).eachCell((c) => {
      c.font = { bold: true, color: { argb: "FFFFFFFF" } };
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_FILL } };
    });
    sh.widths.forEach((w, i) => (ws.getColumn(i + 1).width = w));
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: sh.header.length } };
  }
  return new Uint8Array((await wb.xlsx.writeBuffer()) as ArrayBuffer);
}

export async function exportList(
  ds: DataService,
  entity: RefEntity,
): Promise<{ fileName: string; bytes: Uint8Array; rows: number; mime: string }> {
  const rows = (await ds.repo(entity).all()) as unknown as Record<string, unknown>[];
  const out = buildExport(entity, rows);
  const bytes = await writeExport(out);
  await ds.log({
    entity,
    record_id: "*",
    action: "export",
    summary: `Exported ${rows.length} rows to ${out.fileName}`,
  });
  return {
    fileName: out.fileName,
    bytes,
    rows: rows.length,
    mime:
      out.kind === "text"
        ? "text/plain;charset=utf-8"
        : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  };
}
