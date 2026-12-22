/**
 * To-fill Excel (M9.1, decision 84) - the Python "To fill" file (quote_transfer.write_fill_file / import_filled)
 * for parts that are already in the app: download the ticked To fill parts as one Excel file, people fill the
 * empty (yellow) cells, the file is dropped back and every row is merged into its part by the App ID.
 *
 * Merge rules (answers of 2026-12-11):
 *  - an Excel value goes into a field that is still empty in the app;
 *  - a field that has a different value in the app is a conflict: the app value is kept unless the user picks the
 *    Excel value in the preview;
 *  - a partly filled row is saved (the part stays in To fill and shows what is missing);
 *  - a complete and correct row is submitted;
 *  - "German OK? = Y" or a German text typed in the file confirms the German description (like Python);
 *  - the class suggested by the app is only taken with "Class OK? = Y"; another class typed or picked is taken as it is;
 *  - "Filled by" and "Remarks" are optional and added to the part's remarks.
 *
 * Pure functions only; reading and writing the .xlsx is in services/to-fill-service.ts.
 */
import { CLASS_RE, materialGroupCode, PART_REQUIRED, toFloat } from "./part-checks";
import type { Cell, Rows, Workbook } from "./reference-parsers";
import { SCHEMA, type FieldDef } from "./schema";
import { supplierNumberIn } from "./supplier-match";

export const TO_FILL_SHEET = "To fill";

/**
 * tool: written by the app (formula); known: for reading (grey); fill: required for SAP (yellow when empty);
 * opt: may stay empty; hidden: the App ID.
 */
export type FillKind = "tool" | "known" | "fill" | "opt" | "hidden";
export interface FillColumn {
  key: string;
  head: string;
  width: number;
  kind: FillKind;
  /** the part field the column fills */
  field?: string;
  tip?: string;
}

export const FILL_COLUMNS: readonly FillColumn[] = [
  {
    key: "missing",
    head: "Still missing",
    width: 26,
    kind: "tool",
    tip: "Updates while you type: the required cells of this row that are still empty.",
  },
  {
    key: "desc_en",
    field: "desc_en",
    head: "Description EN (max 40)",
    width: 34,
    kind: "fill",
    tip: "Max. 40 characters - it cannot be changed after saving in SAP.",
  },
  {
    key: "en_ok",
    head: "English OK? (Y)",
    width: 9,
    kind: "opt",
    tip: "The English text was translated by the app. Y = it is right. Editing the English text also counts as checked.",
  },
  {
    key: "desc_de",
    field: "desc_de",
    head: "Description DE (max 40)",
    width: 30,
    kind: "fill",
    tip: "Suggested by the app. Check it: correct it, or put Y in 'German OK?'. Max. 40 characters.",
  },
  {
    key: "de_ok",
    head: "German OK? (Y)",
    width: 9,
    kind: "opt",
    tip: "Y = the German text is right. Editing the German text also counts as checked.",
  },
  { key: "base_uom", field: "base_uom", head: "Unit", width: 7, kind: "fill", tip: "e.g. PCS, SET, M" },
  { key: "mfr_part_no", field: "mfr_part_no", head: "Supplier part no.", width: 20, kind: "fill" },
  {
    key: "manufacturer_no",
    field: "manufacturer_no",
    head: "SAP supplier no.",
    width: 24,
    kind: "fill",
    tip: "Type the number or pick it from the dropdown (sheet 'Suppliers'). It is checked against the supplier list.",
  },
  {
    key: "price",
    field: "price",
    head: "Moving price EUR (net)",
    width: 13,
    kind: "fill",
    tip: "Net price per unit in EUR, after discount.",
  },
  {
    key: "material_group",
    field: "material_group",
    head: "Material group (36..)",
    width: 22,
    kind: "fill",
    tip: "Pick from the dropdown (sheet 'Material groups').",
  },
  {
    key: "class_name",
    field: "class_name",
    head: "Class (pick from list)",
    width: 40,
    kind: "fill",
    tip: "Suggested by the app where it can. Put Y in 'Class OK?', or pick another one from the dropdown (sheet 'Classes'), or type the ECL_B_ code.",
  },
  {
    key: "class_ok",
    head: "Class OK? (Y)",
    width: 9,
    kind: "opt",
    tip: "Y = the suggested class is right. Choosing another class also counts as checked.",
  },
  {
    key: "use_for",
    field: "use_for",
    head: "Use for (lines), e.g. DSM; ECP or N/A",
    width: 26,
    kind: "fill",
    tip: "Lines separated by ; (DSM; ECP; FET), or ONE name for several lines, or N/A if nothing fits.",
  },
  { key: "moq", field: "moq", head: "MOQ (min. order qty)", width: 10, kind: "opt" },
  { key: "reorder_point", field: "reorder_point", head: "Reorder point", width: 10, kind: "fill" },
  { key: "part_category", field: "part_category", head: "Part category", width: 14, kind: "fill" },
  {
    key: "planned_deliv_time",
    field: "planned_deliv_time",
    head: "Lead time (days)",
    width: 10,
    kind: "fill",
    tip: "Planned delivery time in calendar days.",
  },
  {
    key: "country_origin",
    field: "country_origin",
    head: "Country of origin (2 letters)",
    width: 10,
    kind: "fill",
  },
  {
    key: "filled_by",
    head: "Filled by (name, optional)",
    width: 16,
    kind: "opt",
    tip: "Optional: your name - added to the part's remarks.",
  },
  {
    key: "remarks",
    head: "Remarks (optional)",
    width: 30,
    kind: "opt",
    tip: "Optional: a note - added to the part's remarks.",
  },
  { key: "class_tip", head: "Suggested class (do not change)", width: 22, kind: "hidden" },
  { key: "id", head: "App ID (do not change)", width: 22, kind: "hidden" },
];

const FIELDS = SCHEMA.parts.fields as Record<string, FieldDef>;
export const FIELD_COLUMNS = FILL_COLUMNS.filter((c) => c.field);

/** Always in the file: Still missing, the two columns to know the part (grey when filled), the optional ones, App ID. */
const ALWAYS = new Set(["missing", "desc_en", "mfr_part_no", "filled_by", "remarks", "id"]);

/** The column that confirms a suggested text. */
export const OK_COLUMNS = { desc_en: "en_ok", desc_de: "de_ok" } as const;

/** Is the text in the app only a suggestion, not checked by a person yet? */
export const isSuggestion = (part: Record<string, unknown>, field: string): boolean =>
  normValue(field, part[field]) !== "" &&
  (field === "desc_de"
    ? part.de_state !== "confirmed"
    : field === "desc_en" && part.desc_en_suggested === true);

/** Is this field still to be filled for the part (a text: also while it is only a suggestion)? */
export function needsFill(part: Record<string, unknown>, field: string): boolean {
  if (isSuggestion(part, field)) return true;
  if (field === "desc_de") return normValue(field, part.desc_de) === "" || part.de_state !== "confirmed";
  return normValue(field, part[field]) === "";
}

/**
 * The columns of one To-fill file (M9.3, decision 86): only the fields that are missing for at least one of the
 * parts, plus the ones in ALWAYS. "German OK?" and "English OK?" only while such a text is not confirmed, "Class OK?"
 * only when the app suggests a class.
 */
export function columnsFor(parts: readonly Record<string, unknown>[], classTips = false): FillColumn[] {
  const need = (f: string) => parts.some((p) => needsFill(p, f));
  return FILL_COLUMNS.filter((c) => {
    if (ALWAYS.has(c.key)) return true;
    if (c.key === "de_ok") return need("desc_de");
    if (c.key === "en_ok") return parts.some((p) => isSuggestion(p, "desc_en"));
    if (c.key === "class_ok" || c.key === "class_tip") return classTips;
    return !!c.field && need(c.field);
  });
}

/** Can the cell of this column be typed in for the part (the rest is locked)? */
export function openFor(part: Record<string, unknown>, c: FillColumn, classTip = ""): boolean {
  if (c.key === "class_ok") return !!classTip;
  if (c.key === "de_ok") return needsFill(part, "desc_de");
  if (c.key === "en_ok") return isSuggestion(part, "desc_en");
  if (c.kind === "opt") return true;
  return !!c.field && needsFill(part, c.field);
}

/** The required part fields that have a column (use_for and moq only while their setting makes them required). */
export function requiredKeys(useForRequired: boolean, moqRequired = false): string[] {
  const req = new Set<string>([
    ...PART_REQUIRED,
    ...(useForRequired ? ["use_for"] : []),
    ...(moqRequired ? ["moq"] : []),
  ]);
  return FIELD_COLUMNS.filter((c) => req.has(c.field!)).map((c) => c.key);
}

const text = (v: unknown) =>
  v === null || v === undefined
    ? ""
    : String(v)
        .replace(/\u00a0/g, " ")
        .trim()
        .replace(/\s+/g, " ");

/** The cell value of a part field (numbers stay numbers, so Excel can calculate with them). */
export function cellOf(part: Record<string, unknown>, field: string): Cell {
  const v = part[field];
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return v;
  return String(v);
}

/** One row of the file for a part; `classTip`: the suggested class as in the dropdown, for a part without one. */
export function fillRow(part: Record<string, unknown>, classTip = ""): Record<string, Cell> {
  const row: Record<string, Cell> = {};
  for (const c of FILL_COLUMNS) {
    if (c.field) row[c.key] = cellOf(part, c.field);
    else row[c.key] = null;
  }
  row.de_ok = part.de_state === "confirmed" ? "Y" : null;
  row.en_ok = null;
  if (classTip) row.class_name = row.class_tip = classTip;
  row.id = String(part.id);
  return row;
}

/** Part of a file name: no characters Windows refuses, spaces to "_", at most `max` characters. */
export function fileSafe(text: string, max = 30): string {
  return text
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/[^\p{L}\p{N}._ -]+/gu, " ")
    .trim()
    .replace(/\s+/g, "_")
    .slice(0, max)
    .replace(/[._-]+$/, "");
}

/** "Stepan GmbH" -> "Stepan", "RS components" -> "RS_components": the name without the legal form. */
export function supplierShort(name: string): string {
  const words = name
    .replace(/[.,]/g, " ")
    .split(/\s+/)
    .filter(
      (w) =>
        w &&
        !/^(gmbh|ag|kg|co|ltd|inc|llc|sa|srl|spa|bv|nv|se|ges|mbh|corp|corporation|limited|und|&)$/i.test(w),
    );
  return fileSafe(words.slice(0, 2).join(" "), 30);
}

/**
 * File name of a To-fill Excel (decision 85): one quote -> To_fill_<Supplier>_<Quote no>_<date>.xlsx; several quotes
 * of one supplier -> To_fill_<Supplier>_<n>_quotes_<date>.xlsx; mixed or parts typed by hand -> To_fill_<n>_parts_<date>.xlsx.
 */
export function toFillFileName(
  now: Date,
  parts: readonly { quote_id?: string | null }[] = [],
  quotes: readonly { id: string; supplier_name?: string | null; quote_no?: string | null }[] = [],
): string {
  const p = (n: number) => String(n).padStart(2, "0");
  const day = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
  const byId = new Map(quotes.map((q) => [q.id, q]));
  const ids = new Set(parts.map((x) => x.quote_id ?? ""));
  const qs = [...ids].map((id) => byId.get(id));
  const fallback = `To_fill_${parts.length}_parts_${day}.xlsx`;
  if (!parts.length || qs.some((q) => !q)) return fallback;
  const sup = new Set(qs.map((q) => supplierShort(q!.supplier_name ?? "")));
  if (sup.size !== 1 || ![...sup][0]) return fallback;
  const name = [...sup][0]!;
  if (qs.length === 1) {
    const no = fileSafe(qs[0]!.quote_no ?? "", 25);
    return no ? `To_fill_${name}_${no}_${day}.xlsx` : `To_fill_${name}_${day}.xlsx`;
  }
  return `To_fill_${name}_${qs.length}_quotes_${day}.xlsx`;
}

// ------------------------------------------------------------------------------------------------ read back

export interface FilledRow {
  /** Excel row number (2 = first part) */
  row: number;
  id: string;
  /** part field -> typed value (only non-empty cells) */
  values: Record<string, string>;
  deOk: boolean;
  enOk: boolean;
  /** the suggested class still stands there without a Y: not taken ("" = nothing open) */
  classOpen?: string;
  filledBy: string;
  remarks: string;
}

export interface FillFileRead {
  rows: FilledRow[];
  /** a reason when the file is not a To-fill file */
  problem?: string;
}

const YES = /^(y|yes|j|ja|x|ok)$/i;
const headNorm = (s: string) =>
  s
    .toLowerCase()
    .replace(/\*$/, "")
    .replace(/[^a-z0-9]+/g, "");

/** Excel cell -> text as typed (numbers with a dot, like the app's number reader expects). */
function cellText(v: Cell | undefined): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return String(v);
  if (typeof v === "boolean") return v ? "Y" : "";
  return text(v);
}

export function readFillFile(wb: Workbook): FillFileRead {
  const rows: Rows | undefined = wb[TO_FILL_SHEET];
  if (!rows || !rows.length)
    return { rows: [], problem: `No sheet '${TO_FILL_SHEET}' - this is not a To-fill file of the app` };
  const header = Array.from(rows[0] ?? [], (c) => headNorm(cellText(c)));
  const at = new Map<string, number>();
  for (const c of FILL_COLUMNS) {
    const i = header.indexOf(headNorm(c.head));
    if (i >= 0) at.set(c.key, i);
  }
  if (!at.has("id"))
    return { rows: [], problem: "Column 'App ID (do not change)' is missing - was it deleted?" };
  const out: FilledRow[] = [];
  for (let r = 1; r < rows.length; r++) {
    const cells = rows[r] ?? [];
    const get = (k: string) => (at.has(k) ? cellText(cells[at.get(k)!]) : "");
    const id = get("id");
    if (!id) continue;
    const values: Record<string, string> = {};
    for (const c of FIELD_COLUMNS) {
      const v = get(c.key);
      if (v) values[c.field!] = v;
    }
    const tip = get("class_tip");
    let classOpen = "";
    if (
      tip &&
      values.class_name &&
      sameValue("class_name", values.class_name, tip) &&
      !YES.test(get("class_ok"))
    ) {
      classOpen = values.class_name;
      delete values.class_name;
    }
    out.push({
      row: r + 1,
      id,
      values,
      deOk: YES.test(get("de_ok")),
      enOk: YES.test(get("en_ok")),
      ...(classOpen ? { classOpen } : {}),
      filledBy: get("filled_by"),
      remarks: get("remarks"),
    });
  }
  return { rows: out };
}

// ------------------------------------------------------------------------------------------------ merge

/** A value in a comparable form: the SAP value the check would make of it. */
export function sameValue(field: string, a: unknown, b: unknown): boolean {
  return normValue(field, a) === normValue(field, b);
}

export function normValue(field: string, v: unknown): string {
  const s = text(v);
  if (!s) return "";
  const d = FIELDS[field];
  if (d?.type === "number") {
    try {
      const n = toFloat(typeof v === "number" ? v : s);
      return n === null ? "" : String(n);
    } catch {
      return s;
    }
  }
  if (field === "class_name") {
    const m = CLASS_RE.exec(s);
    return m ? `ECL_B_${m[1]}` : s.toUpperCase();
  }
  if (field === "manufacturer_no") return supplierNumberIn(s);
  if (field === "material_group") return materialGroupCode(s);
  if (field === "use_for") return s.toUpperCase().replace(/\s*[;,]\s*/g, "; ");
  if (["base_uom", "country_origin", "mfr_part_no", "part_category"].includes(field)) return s.toUpperCase();
  return s;
}

export interface Conflict {
  field: string;
  app: string;
  excel: string;
}

export interface RowMerge {
  /** fields filled from Excel because they were empty in the app */
  fill: Record<string, string>;
  /** different values: the app value stays unless the user picks the Excel value */
  conflicts: Conflict[];
  /** the German / English text is confirmed by this row */
  confirmDe: boolean;
  confirmEn: boolean;
}

/**
 * Excel row + saved part -> what changes (Excel numbers come as "12.5", which the number reader takes).
 * A text the app only suggested is replaced by the one typed in the Excel, and typing it counts as checked.
 */
export function mergeRow(part: Record<string, unknown>, r: FilledRow): RowMerge {
  const fill: Record<string, string> = {};
  const conflicts: Conflict[] = [];
  for (const [field, v] of Object.entries(r.values)) {
    const app = part[field];
    if (normValue(field, app) === "") fill[field] = v;
    else if (sameValue(field, app, v)) continue;
    else if (isSuggestion(part, field)) fill[field] = v;
    else conflicts.push({ field, app: text(app), excel: v });
  }
  const checked = (field: "desc_de" | "desc_en", ok: boolean) =>
    field in fill || (ok && isSuggestion(part, field));
  return { fill, conflicts, confirmDe: checked("desc_de", r.deOk), confirmEn: checked("desc_en", r.enOk) };
}

/** The remark line of a row: "2026-12-11 user: To-fill Excel, filled by Anna - <remarks>" (empty = none). */
export function remarkLine(r: FilledRow, user: string, day: string, file: string): string {
  if (!r.filledBy && !r.remarks) return "";
  const who = r.filledBy ? `, filled by ${r.filledBy}` : "";
  return `${day} ${user}: To-fill Excel ${file}${who}${r.remarks ? ` - ${r.remarks}` : ""}`;
}
