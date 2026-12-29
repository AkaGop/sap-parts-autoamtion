/** Reads what the business figures of the dashboard need and writes their tables to Excel (M15.2). */
import type { StatLine, StatPart, StatQuote, StatRun } from "../domain/analytics";
import { listParts, type ListParts } from "../domain/list-stats";
import type { DataService } from "./data-service";
import { writeExport } from "./export-service";
import { listQuotes } from "./quote-service";

export interface StatData {
  parts: StatPart[];
  quotes: StatQuote[];
  lines: StatLine[];
  runs: StatRun[];
}

export async function loadStatData(ds: DataService): Promise<StatData> {
  const [parts, quotes, lines, runs] = await Promise.all([
    ds.repo("parts").all(),
    listQuotes(ds),
    ds.repo("quoteLines").all(),
    ds.repo("handovers").all(),
  ]);
  return { parts, quotes, lines, runs } as unknown as StatData;
}

/** Every spare part of the master list, prices in EUR with the rates of today (decision 127). */
export async function loadListParts(ds: DataService): Promise<ListParts> {
  const [rows, rates, suppliers] = await Promise.all([
    ds.repo("masterList").all(),
    ds.repo("exchangeRates").all(),
    ds.repo("suppliers").all(),
  ]);
  return listParts(rows, {
    rates: new Map(rates.map((r) => [r.currency.toUpperCase(), r.rate_to_eur])),
    suppliers: new Map(suppliers.map((s) => [s.supplier_no.replace(/^0+/, ""), s.name])),
  });
}

/** A table on the page and in the Excel. */
export interface StatTable {
  key: string;
  title: string;
  columns: { label: string; kind?: "number" | "eur" | "percent" | "days" }[];
  rows: (string | number | null)[][];
  /** where the first cell of each row leads to */
  links?: string[];
}

/** Excel does not allow these in the name of a sheet, nor more than 31 characters. */
const sheetName = (s: string) => s.replace(/[\\/?*[\]:]/g, " ").slice(0, 31);

export const exportStats = (ds: DataService, name: string, tables: readonly StatTable[]) =>
  exportTables(ds, `Statistics_${name}.xlsx`, tables);

/** One sheet per table, every row. */
export async function exportTables(
  ds: DataService,
  fileName: string,
  tables: readonly StatTable[],
): Promise<{ fileName: string; bytes: Uint8Array }> {
  const bytes = await writeExport({
    kind: "xlsx",
    fileName,
    sheets: tables.map((x) => ({
      name: sheetName(x.title),
      header: x.columns.map((c) => c.label),
      widths: x.columns.map((c, i) => (c.kind ? 14 : i === 0 ? 34 : 28)),
      rows: x.rows,
    })),
  });
  await ds.log({
    entity: "parts",
    record_id: "*",
    action: "export",
    summary: `Exported ${fileName}`,
  });
  return { fileName, bytes };
}
