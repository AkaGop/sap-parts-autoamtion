/** Reads what the dashboard needs, the same parts for every tab, and writes its tables to Excel (M15.2, decision 128). */
import type { StatLine, StatPart, StatQuote, StatRun } from "../domain/analytics";
import {
  listParts,
  withCreated,
  type CreatedPart,
  type ListParts,
  type MasterLike,
} from "../domain/list-stats";
import type { SavedMissing } from "../domain/missing-part";
import { SupplierIndex } from "../domain/supplier-match";
import type { DataService } from "./data-service";
import { writeExport } from "./export-service";
import { kpiHistory, type KpiDay } from "./kpi-history-service";
import { machineNames } from "./masterlist-service";
import { missingParts } from "./missing-part-service";
import { listQuotes, supplierNoFor } from "./quote-service";
import { riskDecisions } from "./risk-service";
import { getSetting } from "./settings-service";

export interface StatData {
  /** every spare part: the master list, and what was created in the app */
  list: ListParts;
  /** the parts of the app with their steps */
  parts: StatPart[];
  /** the supplier has the name of the supplier list, as in `list` */
  quotes: StatQuote[];
  lines: StatLine[];
  runs: StatRun[];
  /** the management figures of earlier months */
  history: KpiDay[];
  /** newest first */
  missing: SavedMissing[];
}

export async function loadStatData(ds: DataService): Promise<StatData> {
  const [
    master,
    parts,
    quotes,
    lines,
    runs,
    rates,
    suppliers,
    aliases,
    machines,
    long,
    history,
    decisions,
    missing,
  ] = await Promise.all([
    ds.repo("masterList").all(),
    ds.repo("parts").all(),
    listQuotes(ds),
    ds.repo("quoteLines").all(),
    ds.repo("handovers").all(),
    ds.repo("exchangeRates").all(),
    ds.repo("suppliers").all(),
    ds.repo("supplierAliases").all(),
    machineNames(ds),
    getSetting<string>(ds, "dashboard.longDelivery"),
    kpiHistory(ds),
    riskDecisions(ds),
    missingParts(ds),
  ]);
  const plain = (no: string) => no.replace(/^0+/, "");
  const names = new Map(suppliers.map((s) => [plain(s.supplier_no), s.name]));
  const refs = { aliases, suppliers: suppliers.length ? new SupplierIndex(suppliers) : null };
  const known = new Map<string, string>();
  /** the search over all suppliers is slow: once per name */
  const supplierNo = (name: string) => {
    let no = known.get(name);
    if (no === undefined) known.set(name, (no = plain(supplierNoFor(name, refs))));
    return no;
  };
  return {
    list: listParts(
      withCreated(master as unknown as MasterLike[], parts as unknown as CreatedPart[], machines),
      {
        rates: new Map(rates.map((r) => [r.currency.toUpperCase(), r.rate_to_eur])),
        suppliers: names,
        supplierNo,
        longDays: Number(long),
        decisions,
      },
    ),
    parts: parts as unknown as StatPart[],
    quotes: quotes.map((q) => {
      const said = q.supplier_name?.trim() ?? "";
      const no = plain(q.supplier_no?.trim() ?? "") || (said && supplierNo(said));
      return { ...q, supplier_name: names.get(no) ?? said };
    }) as unknown as StatQuote[],
    lines: lines as unknown as StatLine[],
    runs: runs as unknown as StatRun[],
    history,
    missing,
  };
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
