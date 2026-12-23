/**
 * Turns today's Excel files into records (pure functions on sheet rows). Used by the seed builder
 * now and by Import from Excel (M2.3) later. Rules follow the Python tool where it has them.
 */
import type { NewRecord } from "./types";

export type Cell = string | number | boolean | null;
export type Rows = Cell[][];
export type Workbook = Record<string, Rows>;

export const str = (v: Cell | undefined) => (v === null || v === undefined ? "" : String(v).trim());
const norm = (s: string) => s.toLowerCase().replace(/[\s_.\-*()]+/g, "");

/** Index of the first header containing one of the words (normalised). */
export function col(header: Cell[], ...words: string[]): number {
  const h = Array.from(header, (c) => norm(str(c))); // Array.from: empty cells leave holes
  for (const w of words) {
    const i = h.findIndex((x) => x.includes(norm(w)));
    if (i >= 0) return i;
  }
  return -1;
}

function sheet(wb: Workbook, ...names: string[]): Rows {
  for (const n of names) if (wb[n]) return wb[n];
  const first = Object.values(wb)[0];
  if (!first) throw new Error(`Sheet ${names.join(" / ")} not found`);
  return first;
}

/** Optional "Active (Y/N)" column written by Export to Excel: missing column or empty cell = active. */
function yes(r: Cell[], i: number): boolean {
  if (i < 0) return true;
  const v = r[i];
  if (typeof v === "boolean") return v;
  return !["N", "NO", "FALSE", "0"].includes(str(v).toUpperCase());
}

function need(i: number, what: string): number {
  if (i < 0) throw new Error(`Column "${what}" not found`);
  return i;
}

/** Material_Code.xlsx: Keyword | Language | Ty. | Class */
export function parseClasses(wb: Workbook): NewRecord<"classes">[] {
  const [head = [], ...rows] = sheet(wb, "Sheet1");
  const c = need(col(head, "class"), "Class");
  const k = need(col(head, "keyword"), "Keyword");
  const l = col(head, "language");
  const t = col(head, "ty.");
  const a = col(head, "active");
  return rows
    .filter((r) => str(r[c]))
    .map((r) => ({
      class_name: str(r[c]),
      keyword: str(r[k]),
      language: str(r[l]) || null,
      class_type: str(r[t]) || null,
      active: yes(r, a),
    }));
}

/**
 * Tool_lines.xlsx, Python rules (load_tool_lines): one code = a line (first meaning wins), a row with
 * several codes ("DSM, ELP, ENY", "(DFX, UBY)") = a group named after its meaning, kept only when all
 * its codes are known lines. N/A is always allowed.
 */
export function parseToolLines(wb: Workbook): { records: NewRecord<"toolLines">[]; skipped: string[] } {
  const [head = [], ...rows] = sheet(wb, "Lines");
  let c = col(head, "abbrev");
  if (c < 0) c = 0;
  let n = head.findIndex((h, i) => i !== c && /name|process/i.test(str(h)));
  if (n < 0) n = c === 0 ? 1 : 0;
  const a = col(head, "active");
  const kc = head.findIndex((h) => /^kind$/i.test(str(h)));
  const lines = new Map<string, NewRecord<"toolLines">>();
  const groups: { name: string; codes: string[]; active: boolean }[] = [];
  const skipped: string[] = [];
  for (const r of rows) {
    const code = str(r[c]).toUpperCase().replace(/\s+/g, " ");
    const meaning = str(r[n]);
    if (!code) continue;
    if (!/[,;()]/.test(code)) {
      if (lines.has(code)) continue;
      const guess =
        code === "N/A" ? "na" : / /.test(code) || /several lines/i.test(meaning) ? "name" : "line";
      const given = kc >= 0 ? str(r[kc]).toLowerCase() : "";
      const kind = given === "line" || given === "name" || given === "na" ? given : guess;
      lines.set(code, { code, meaning: meaning || null, kind, members: null, active: yes(r, a) });
    } else {
      const codes = code.split(/[,;()\s]+/).filter(Boolean);
      if (meaning && codes.length >= 2) groups.push({ name: meaning, codes, active: yes(r, a) });
      else skipped.push(code);
    }
  }
  if (!lines.has("N/A"))
    lines.set("N/A", {
      code: "N/A",
      meaning: "nothing fits (typed on purpose)",
      kind: "na",
      members: null,
      active: true,
    });
  const records = [...lines.values()];
  const seen = new Set<string>();
  for (const g of groups) {
    const key = g.name.toUpperCase();
    if (!g.codes.every((x) => lines.has(x))) skipped.push(`${g.name} (${g.codes.join(", ")}: unknown line)`);
    else if (seen.has(key) || lines.has(key)) skipped.push(`${g.name} (duplicate name)`);
    else {
      seen.add(key);
      records.push({
        code: g.name,
        meaning: g.codes.join(", "),
        kind: "group",
        members: g.codes,
        active: g.active,
      });
    }
  }
  return { records, skipped };
}

/** Name given to supplier numbers whose names were unreadable in the SAP export (decision 51). */
export const UNREADABLE_SUPPLIER = "(name unreadable in the SAP export)";

/**
 * Supplier_Master_List.xlsx, sheet Supplier_Master_Clean, plus the numbers of sheet Removed_PDF_Artifacts
 * (names unreadable in the export; the Python tool accepts these numbers too - decision 51).
 */
export function parseSuppliers(wb: Workbook): NewRecord<"suppliers">[] {
  const [head = [], ...rows] = sheet(wb, "Supplier_Master_Clean");
  const no = need(col(head, "supplier_number", "supplier no", "number"), "Supplier_Number");
  const name = need(col(head, "supplier_name", "name"), "Supplier_Name");
  const [st, co, pc, ci, por, a] = [
    col(head, "searchterm"),
    col(head, "country"),
    col(head, "postal"),
    col(head, "city"),
    col(head, "por"),
    col(head, "active"),
  ];
  const out: NewRecord<"suppliers">[] = rows
    .filter((r) => str(r[no]))
    .map((r) => ({
      supplier_no: str(r[no]),
      name: str(r[name]),
      search_term: str(r[st]) || null,
      country: str(r[co]) || null,
      postal_code: str(r[pc]) || null,
      city: str(r[ci]) || null,
      por: str(r[por]) || null,
      active: yes(r, a),
    }));
  const [ah = [], ...art] = wb.Removed_PDF_Artifacts ?? [];
  const an = col(ah, "supplier_number");
  if (an >= 0) {
    const known = new Set(out.map((s) => s.supplier_no));
    const ap = col(ah, "por");
    for (const r of art) {
      const n = str(r[an]);
      if (!/^\d{4,10}$/.test(n) || known.has(n)) continue;
      known.add(n);
      const p = str(r[ap]);
      out.push({
        supplier_no: n,
        name: UNREADABLE_SUPPLIER,
        search_term: null,
        country: null,
        postal_code: null,
        city: null,
        por: /^\d{4}$/.test(p) ? p : null,
        active: true,
      });
    }
  }
  return out;
}

/** Suppliers.xlsx: Supplier (as in the quotes) | SAP supplier no. | Country | Manufacturer name | Note */
export function parseSupplierAliases(wb: Workbook): NewRecord<"supplierAliases">[] {
  const [head = [], ...rows] = sheet(wb, "Suppliers");
  const q = need(col(head, "as in the quotes", "supplier"), "Supplier (as in the quotes)");
  const [no, co, mn, note] = [
    col(head, "sap supplier", "supplier no"),
    col(head, "country"),
    col(head, "manufacturer"),
    col(head, "note"),
  ];
  return rows
    .filter((r) => str(r[q]))
    .map((r) => ({
      quote_name: str(r[q]),
      supplier_no: str(r[no]) || null,
      country: str(r[co]) || null,
      manufacturer_name: str(r[mn]) || null,
      note: str(r[note]) || null,
    }));
}

/** Glossary_EN_DE.xlsx: sheet Glossary (seed terms) + sheet Learned (confirmed descriptions). */
export function parseGlossary(wb: Workbook): NewRecord<"glossary">[] {
  const out: NewRecord<"glossary">[] = [];
  const [gh = [], ...g] = wb.Glossary ?? [];
  const [ge, gd, gn, gs] = [col(gh, "english"), col(gh, "german"), col(gh, "note"), col(gh, "sap")];
  for (const r of g)
    if (str(r[ge]) && str(r[gd]))
      out.push({
        en: str(r[ge]),
        de: str(r[gd]),
        note: str(r[gn]) || null,
        source: "seed",
        sap_matnr: str(r[gs]) || null,
      });
  const [lh = [], ...l] = wb.Learned ?? [];
  const [le, ld, ln, lnote] = [
    col(lh, "description en"),
    col(lh, "description de"),
    col(lh, "sap"),
    col(lh, "note"),
  ];
  for (const r of l)
    if (str(r[le]) && str(r[ld]))
      out.push({
        en: str(r[le]),
        de: str(r[ld]),
        note: str(r[lnote]) || null,
        source: "learned",
        sap_matnr: str(r[ln]) || null,
      });
  return out;
}

/** SP_input_template.xlsx, sheet "Material groups". */
export function parseMaterialGroups(wb: Workbook): NewRecord<"materialGroups">[] {
  const [head = [], ...rows] = sheet(wb, "Material groups");
  const c = need(col(head, "material group"), "Material group");
  const m = need(col(head, "meaning"), "Meaning");
  const a = col(head, "active");
  return rows
    .filter((r) => str(r[c]))
    .map((r) => ({ code: str(r[c]), meaning: str(r[m]), active: yes(r, a) }));
}

/** Machine_manufacturers.xlsx: the app's own export, no file of the Python tool. */
export function parseMachineNames(wb: Workbook): NewRecord<"machineNames">[] {
  const [head = [], ...rows] = sheet(wb, "Machine manufacturers");
  const u = need(col(head, "use for"), "Use for");
  const m = need(col(head, "manufacturer"), "Machine manufacturer");
  return rows.filter((r) => str(r[u])).map((r) => ({ use_for: str(r[u]), manufacturer: str(r[m]) }));
}

/** SP_input_template.xlsx, sheet CharMap: rows until the first empty one (below are help texts). */
export function parseCharMap(wb: Workbook): NewRecord<"charMap">[] {
  const [, ...rows] = sheet(wb, "CharMap");
  const out: NewRecord<"charMap">[] = [];
  for (const r of rows) {
    if (!str(r[0]) || !str(r[1])) break;
    out.push({ characteristic: str(r[0]), part_field: str(r[1]) });
  }
  return out;
}

export interface SapDefault {
  value: string;
  note: string;
}

/** SP_input_template.xlsx, sheet Defaults: Setting | Value | Where / note. */
export function parseSapProfile(wb: Workbook): NewRecord<"sapProfiles"> {
  const [, ...rows] = sheet(wb, "Defaults");
  const values: Record<string, SapDefault> = {};
  for (const r of rows) if (str(r[0])) values[str(r[0])] = { value: str(r[1]), note: str(r[2]) };
  const plant = values.plant?.value || "0230";
  return { name: `HTB3 / ${plant}`, plant, values };
}

/** exchange_rates.txt: CUR=rate lines, # = comment. Export to Excel adds " @YYYY-MM-DD" for "valid from". */
export function parseExchangeRates(text: string): NewRecord<"exchangeRates">[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => {
      const [cur = "", rest = ""] = l.split("=");
      const [rate = "", from = ""] = rest.split("@");
      return {
        currency: cur.trim().toUpperCase(),
        rate_to_eur: Number(rate.trim().replace(",", ".")),
        valid_from: /^\d{4}-\d{2}-\d{2}$/.test(from.trim()) ? from.trim() : null,
      };
    });
}
