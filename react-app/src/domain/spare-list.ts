/**
 * The spare part list people kept in Excel (decision 127): its rows become rows of the master list, so the dashboard
 * counts the parts of before the app too. Pure: finds the columns by their headers, reads each row, says what looks
 * wrong, and compares with what is stored. Nothing is ever deleted, and an empty cell changes nothing.
 */
import { masterNum } from "./master-list";
import type { Cell, Rows } from "./reference-parsers";

/** Headers of the list and of the app's own export, without spaces and signs ("number" and "no." are the same). */
const HEADERS: Record<string, readonly string[]> = {
  item_no: ["itemno", "pos", "position"],
  supplier_description: ["supplierproductdescription", "supplierdescription", "description"],
  supplier_part_no: ["suppliersparepartno", "supplierpartno"],
  manufacturer: ["sparepartmanufacturer", "manufacturer"],
  mfr_part_no: ["manufacturersparepartno", "manufacturerpartno", "mfrpartno"],
  standard_designation: ["standarddesignation"],
  quantity: ["qty", "quantity", "menge"],
  unit: ["unit"],
  moq: ["moq"],
  price: ["sparepartprice", "unitprice", "price"],
  currency: ["currency"],
  lead_time: ["deliverytimedays", "deliverytime", "leadtimedays", "leadtime"],
  min_stock: ["suggestedminimalstock", "suggestedminimumstock", "minimumstock", "minimalstock"],
  part_type: ["typesparepartconsumable", "type"],
  storage_conditions: ["specialstorageconditions"],
  sap_matnr: ["atssapno", "sapno", "sapmaterialno"],
  sap_created_by: ["sapmasterdatacreatedby"],
  date: ["date", "datum"],
  supplier: ["sparepartsupplier", "supplier"],
  country_origin: ["countryoforigin"],
  machine_manufacturer: ["machinemanufacturer"],
  mnt_engineer: ["mntengineer"],
  comments: ["comments", "comment", "kommentar"],
  transfer_flag: ["transfersapsparepartlist", "ubertragensapersatzteilliste"],
};
const FIELDS = Object.keys(HEADERS);
const NUMBERS = new Set(["item_no", "quantity", "moq", "price", "min_stock"]);
const MAX_TEXT = 255;
/** A quantity this big is an SAP number in the wrong column. */
const MAX_QUANTITY = 100_000;

export const headerKey = (v: unknown) =>
  String(v ?? "")
    .normalize("NFD")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .replace(/number/g, "no");

export type FindingKind =
  "quantity" | "price" | "currency" | "date" | "sapNo" | "sapTwice" | "twice" | "deleted";
/** Something a person should look at; `row` = the row in Excel. */
export interface Finding {
  row: number;
  kind: FindingKind;
  /** what the cell says */
  value: string;
  /** another row, or how the cell was read */
  other?: string;
}

export type ListRecord = Record<string, string | number | null>;

export interface SpareList {
  records: ListRecord[];
  findings: Finding[];
}

const text = (v: Cell | undefined) =>
  v === null || v === undefined ? "" : String(v).replace(/\s+/g, " ").trim();

/** Where the header row is and which column holds what; null = this sheet is no spare part list. */
export function findColumns(rows: Rows): { header: number; columns: Record<string, number> } | null {
  let best: { header: number; columns: Record<string, number> } | null = null;
  for (let r = 0; r < Math.min(rows.length, 20); r++) {
    const keys = rows[r]!.map(headerKey);
    const columns: Record<string, number> = {};
    for (const f of FIELDS) {
      const at = HEADERS[f]!.map((h) => keys.indexOf(h)).find((i) => i >= 0);
      if (at !== undefined) columns[f] = at;
    }
    const n = Object.keys(columns).length;
    if (n > Object.keys(best?.columns ?? {}).length) best = { header: r, columns };
  }
  const has = (f: string) => best !== null && f in best.columns;
  return has("supplier_description") && has("supplier") && has("price") ? best : null;
}

const CURRENCIES: Record<string, string> = {
  "€": "EUR",
  EURO: "EUR",
  $: "USD",
  US$: "USD",
  "£": "GBP",
  "¥": "JPY",
  YEN: "JPY",
};
export function currencyCode(v: string): string | null {
  const s = v.trim().toUpperCase();
  return CURRENCIES[s] ?? (/^[A-Z]{3}$/.test(s) ? s : null);
}

/** 2024/02/09, 09.02.2024, or the day number of Excel -> 2024-02-09. */
export function listDate(v: Cell | undefined): string | null {
  if (typeof v === "number")
    return v > 30_000 && v < 60_000 ? new Date((v - 25_569) * 86_400_000).toISOString().slice(0, 10) : null;
  const s = text(v);
  const y = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/.exec(s);
  const d = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?!\d)/.exec(s);
  const [year, month, day] = y ? [y[1], y[2], y[3]] : d ? [d[3], d[2], d[1]] : [];
  if (!year) return null;
  const iso = `${year}-${month!.padStart(2, "0")}-${day!.padStart(2, "0")}`;
  const t = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().startsWith(iso) ? iso : null;
}

const typeOf = (s: string) => {
  const k = headerKey(s);
  return k.startsWith("cons") ? "Consumable" : k === "sparepart" ? "Spare part" : s;
};

/** Struck through or "gelöscht" in the comment: the part is not used any more. */
export const isDeleted = (comments: unknown) =>
  /gel(ö|oe)scht|\bdeleted\b/i.test(String(comments ?? "").normalize("NFC"));

const squeeze = (v: unknown) =>
  String(v ?? "")
    .toUpperCase()
    .replace(/\s+/g, "");
/** The same part without an SAP number: supplier, part number and description. */
const keyOf = (r: Record<string, unknown>) =>
  [r.supplier, r.supplier_part_no || r.mfr_part_no, r.supplier_description].map(squeeze).join("|");

/** `struck[i]` = the cells of row i are struck through. Null = no spare part list. */
export function readSpareList(rows: Rows, struck: readonly boolean[] = []): SpareList | null {
  const found = findColumns(rows);
  if (!found) return null;
  const { header, columns } = found;
  const records: ListRecord[] = [];
  const findings: Finding[] = [];
  const numbers = new Map<string, number>();
  const keys = new Map<string, number>();
  for (let i = header + 1; i < rows.length; i++) {
    const row = i + 1;
    const cell = (f: string) => (columns[f] === undefined ? null : (rows[i]![columns[f]] ?? null));
    const note = (kind: FindingKind, value: string, other?: string) =>
      findings.push({ row, kind, value, ...(other === undefined ? {} : { other }) });
    const r: ListRecord = {};
    for (const f of FIELDS)
      r[f] = NUMBERS.has(f)
        ? masterNum(text(cell(f)).replace(/[€$£¥]/g, ""))
        : text(cell(f)).slice(0, MAX_TEXT) || null;
    if (!r.supplier_description && !r.supplier_part_no && !r.sap_matnr) continue;

    if (r.quantity !== null && Number(r.quantity) >= MAX_QUANTITY) {
      note("quantity", String(r.quantity));
      r.quantity = null;
    }
    // "1.226 €" is 1,226: a price with exactly three decimals was typed with a German thousands point
    const price = text(cell("price"));
    if (/^[1-9]\d{0,2}[.,]\d{3}$/.test(price.replace(/[€$£¥\s]/g, ""))) {
      r.price = Math.round(Number(r.price) * 1000);
      note("price", price, String(r.price));
    }
    const said = text(cell("currency")) || (/[€$£¥]/.exec(price)?.[0] ?? "");
    r.currency = currencyCode(said);
    if (said && !r.currency) note("currency", said);
    const day = text(cell("date"));
    r.date = listDate(cell("date"));
    if (day && !r.date) note("date", day);
    if (r.part_type) r.part_type = typeOf(String(r.part_type));

    const gone = struck[i] === true;
    if (gone && !isDeleted(r.comments))
      r.comments = `Deleted (struck through in the list)${r.comments ? `: ${r.comments}` : ""}`;
    if (gone || isDeleted(r.comments)) note("deleted", String(r.supplier_description ?? r.sap_matnr ?? ""));

    if (r.sap_matnr) {
      const no = String(r.sap_matnr).replace(/\s/g, "").replace(/^0+/, "");
      const first = numbers.get(no);
      if (!/^\d{5,10}$/.test(no)) {
        note("sapNo", String(r.sap_matnr));
        r.sap_matnr = null;
      } else if (first) {
        // one number names one row of the master list; the second offer still counts, without the number
        note("sapTwice", no, String(first));
        r.comments = [`Same SAP number as another row: ${no}`, r.comments].filter(Boolean).join(". ");
        r.sap_matnr = null;
      } else {
        numbers.set(no, row);
        r.sap_matnr = no;
      }
    }
    if (!r.sap_matnr) {
      const same = keys.get(keyOf(r));
      if (same) {
        note("twice", String(r.supplier_description ?? r.supplier_part_no), String(same));
        continue;
      }
      keys.set(keyOf(r), row);
    }
    records.push(r);
  }
  return { records, findings };
}

export interface StoredRow extends Record<string, unknown> {
  id: string;
  version: number;
}
export interface ListChange {
  row: StoredRow;
  patch: ListRecord;
}
export interface ListComparison {
  added: ListRecord[];
  changed: ListChange[];
  unchanged: number;
  /** rows of parts the app created itself: they stay as they are */
  own: number;
}

/** What loading the list would do. A row is found by its SAP number, else by supplier, part number and description. */
export function compareList(records: readonly ListRecord[], stored: readonly StoredRow[]): ListComparison {
  const byNo = new Map(stored.filter((s) => s.sap_matnr).map((s) => [String(s.sap_matnr), s]));
  const byKey = new Map(stored.filter((s) => !s.sap_matnr).map((s) => [keyOf(s), s]));
  const out: ListComparison = { added: [], changed: [], unchanged: 0, own: 0 };
  for (const r of records) {
    let row = r.sap_matnr ? byNo.get(String(r.sap_matnr)) : undefined;
    if (!row) {
      row = byKey.get(keyOf(r));
      byKey.delete(keyOf(r)); // one row in the file, one row in the list
    }
    if (!row) {
      out.added.push(r);
      continue;
    }
    if (row.part_id) {
      out.own++;
      continue;
    }
    const patch: ListRecord = {};
    for (const [f, v] of Object.entries(r)) if (v !== null && v !== (row[f] ?? null)) patch[f] = v;
    if (Object.keys(patch).length) out.changed.push({ row, patch });
    else out.unchanged++;
  }
  return out;
}
