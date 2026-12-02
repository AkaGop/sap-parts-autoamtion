/**
 * Live checks of one part - port of the Python tool's validate_row with ClassList.resolve, check_lines and
 * check_supplier (Spare_Part_Creator.py). Same rules, same order, same messages (only "is empty" uses the app
 * field label). Parity: tests/parity/part-checks.test.ts against tests/fixtures/python/validate_row.json.
 *
 * App additions (decision 54): a deactivated supplier, class, material group or tool line is a warning;
 * values are returned cleaned (class code, expanded Use for, 4-digit material group, supplier number,
 * country in capitals) so the form can show and save the SAP value.
 */
import { closeMatches } from "./difflib";
import { SCHEMA, type FieldDef } from "./schema";
import { nameTokens, type SupplierIndex } from "./supplier-match";
import { UNREADABLE_SUPPLIER } from "./reference-parsers";
import { expandLines, norm, USE_FOR_NA, type ToolLines } from "./use-for";

// ---------------------------------------------------------------- classes (Python ClassList)
export const CLASS_RE = /ECL[\s_-]*B[\s_-]*(\d{8})/i;
const CLASS_RE_ALL = /ECL[\s_-]*B[\s_-]*(\d{8})/gi;

export class ClassIndex {
  readonly entries = new Map<string, string>();
  private readonly byKeyword = new Map<string, string>();

  constructor(
    rows: readonly { class_name: string; keyword?: string | null; active?: boolean | null }[],
    readonly source = "Material_Code.xlsx",
  ) {
    for (const r of rows) {
      if (r.active === false) continue;
      const m = CLASS_RE.exec(String(r.class_name ?? ""));
      if (m) this.entries.set(`ECL_B_${m[1]}`, String(r.keyword ?? "").trim());
    }
    for (const [c, k] of this.entries) this.byKeyword.set(norm(k), c);
  }

  get size() {
    return this.entries.size;
  }

  keyword(code: string): string {
    return this.entries.get(code) ?? "";
  }

  /** "keyword  |  code" - the text the Python Excel dropdown shows. */
  static pickText(code: string, keyword: string): string {
    return `${keyword}  |  ${code}`;
  }

  /** [valid code, ""] or [null, error text with suggestions]. */
  resolve(raw: string, description = ""): [string | null, string] {
    const text = (raw ?? "").trim();
    if (!text) return [null, "Class is empty"];
    let m = CLASS_RE.exec(text);
    if (!m && /^\d{8}$/.test(text)) m = CLASS_RE.exec(`ECL_B_${text}`);
    if (!m) {
      const code = this.byKeyword.get(norm(text));
      if (code) return [code, ""];
      return [
        null,
        `Class '${text}' is not a class code (ECL_B_ + 8 digits)${this.suggest(text, description)}`,
      ];
    }
    const code = `ECL_B_${m[1]}`;
    if (this.entries.has(code)) {
      const kw = this.entries.get(code)!;
      const rest = norm(text.replace(CLASS_RE_ALL, "").replace(/\|/g, " "));
      if (rest && !norm(kw).includes(rest) && norm(text) !== norm(code)) {
        const kwCode = this.byKeyword.get(rest);
        if (kwCode && kwCode !== code)
          return [
            null,
            `Class cell mixes two classes: '${text}' (${code} is ${kw}, ${rest.toUpperCase()} is ${kwCode})`,
          ];
      }
      return [code, ""];
    }
    return [
      null,
      `Class ${code} is not in the class list (${this.source})${this.suggest(code, description)}`,
    ];
  }

  /** Classes for a typed text (keyword words and the description) - also used by the class picker. */
  suggestions(wrong: string, description = ""): string[] {
    const tips: string[] = [];
    const digits = wrong.replace(/\D/g, "");
    if (digits.length >= 6) {
      const near = closeMatches(
        digits,
        [...this.entries.keys()].map((c) => c.slice(6)),
        3,
        0.75,
      );
      tips.push(...near.map((d) => `ECL_B_${d}`));
    }
    const words = new Set(`${wrong} ${description}`.toUpperCase().match(/[A-Za-z]{4,}/g) ?? []);
    if (words.size) {
      const scored = [...this.entries].map(([c, k]) => {
        const ku = k.toUpperCase();
        let s = 0;
        for (const w of words) if (ku.includes(w)) s++;
        return [s, c] as const;
      });
      scored.sort((a, b) => b[0] - a[0] || (b[1] > a[1] ? 1 : b[1] < a[1] ? -1 : 0));
      tips.push(
        ...scored
          .slice(0, 3)
          .filter(([s]) => s > 0)
          .map(([, c]) => c),
      );
    }
    return [...new Set(tips)].slice(0, 4);
  }

  private suggest(wrong: string, description: string): string {
    const tips = this.suggestions(wrong, description);
    if (!tips.length) return "";
    return ". Did you mean: " + tips.map((c) => `${c} (${this.entries.get(c)})`).join(", ");
  }
}

// ---------------------------------------------------------------- material groups
/** Maintenance spare parts use only 3601 - 3608 (SAP list "Material Group", 09.10.2026). */
export const MATERIAL_GROUPS: ReadonlyMap<string, string> = new Map([
  ["3601", "Drive element"],
  ["3602", "Machine element"],
  ["3603", "Line element"],
  ["3604", "Dense-element"],
  ["3605", "Accessories"],
  ["3606", "Electro-technology"],
  ["3607", "Measur./control tech"],
  ["3608", "Facility maintenance materials"],
]);

/** "3602 - Machine element" / 3602 / "3602.0" -> "3602". */
export function materialGroupCode(text: unknown): string {
  const s = cellStr(text);
  const m = /^\s*(\d{4})/.exec(s);
  return m ? m[1]! : s.trim();
}

/**
 * Allowed groups: the setting (e.g. "3601-3608" or "3601;3602"), meanings from the reference list.
 * `withInactive` false leaves out the groups switched off in the reference list (for pickers).
 */
export function allowedMaterialGroups(
  spec: string,
  rows: readonly { code: string; meaning?: string | null; active?: boolean | null }[],
  withInactive = false,
): Map<string, string> {
  const meaning = new Map<string, string>(MATERIAL_GROUPS);
  const off = new Set<string>();
  for (const r of rows) {
    meaning.set(r.code, r.meaning ?? "");
    if (r.active === false) off.add(r.code);
  }
  const out = new Map<string, string>();
  const add = (c: string) => {
    if (withInactive || !off.has(c)) out.set(c, meaning.get(c) ?? "");
  };
  if (!spec.trim()) {
    for (const c of meaning.keys()) add(c);
    return out;
  }
  for (const part of spec.split(/[;,\s]+/)) {
    const m = /^(\d{4})-(\d{4})$/.exec(part);
    if (m) for (let c = Number(m[1]); c <= Number(m[2]); c++) add(String(c));
    else if (part) add(part);
  }
  return out;
}

// ---------------------------------------------------------------- helpers (Python cell_str / to_float)
function cellStr(v: unknown): string {
  if (v === null || v === undefined) return "";
  return String(v).trim();
}

const PY_FLOAT = /^[+-]?(?:(?:\d+(?:_\d+)*)?\.?\d+(?:_\d+)*|\d+(?:_\d+)*\.)(?:[eE][+-]?\d+(?:_\d+)*)?$/;

/** Python to_float: "1.234,56" and "1,5" read as German numbers; null when empty; throws when not a number. */
export function toFloat(v: unknown): number | null {
  if (typeof v === "number") return v;
  let s = cellStr(v).replace(/ /g, "");
  if (!s) return null;
  if (s.includes(",") && s.includes(".")) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(/,/g, ".");
  if (/^[+-]?(inf|infinity)$/i.test(s)) return s.startsWith("-") ? -Infinity : Infinity;
  if (/^[+-]?nan$/i.test(s)) return NaN;
  if (!PY_FLOAT.test(s)) throw new Error("not a number");
  return Number(s.replace(/_/g, ""));
}

const isEmpty = (v: unknown) => v === null || v === undefined || (typeof v === "string" && !v.trim());

// ---------------------------------------------------------------- the check
export interface PartRules {
  classes: ClassIndex | null;
  toolLines: ToolLines | null;
  /** deactivated reference rows: still accepted, but a warning (decision 54) */
  inactive?: { classes?: ReadonlySet<string>; lines?: ReadonlySet<string>; groups?: ReadonlySet<string> };
  suppliers: SupplierIndex | null;
  supplierStrict: boolean;
  materialGroups: ReadonlyMap<string, string> | null;
  useForRequired: boolean;
  /** 0 = no limit */
  useForMax: number;
}

export const NO_RULES: PartRules = {
  classes: null,
  toolLines: null,
  suppliers: null,
  supplierStrict: true,
  materialGroups: null,
  useForRequired: false,
  useForMax: 0,
};

export type IssueLevel = "error" | "warning";
export interface PartIssue {
  field: string;
  code: string;
  message: string;
  level: IssueLevel;
}
export interface PartNote {
  field: string;
  text: string;
}
export interface PartCheck {
  issues: PartIssue[];
  /** cleaned SAP values that differ from the input */
  clean: Record<string, string>;
  notes: PartNote[];
}

/** Python INPUT_REQUIRED (Create (Y/N) is not a field in the app). */
export const PART_REQUIRED = [
  "desc_en",
  "desc_de",
  "base_uom",
  "material_group",
  "class_name",
  "mfr_part_no",
  "manufacturer_no",
  "country_origin",
  "reorder_point",
  "planned_deliv_time",
  "part_category",
  "price",
] as const;

const FIELDS = SCHEMA.parts.fields as Record<string, FieldDef>;
const YES_NO = new Set(["y", "n", "yes", "no", "j", "ja", "nein", "x"]);

/** All checks for one part (form values or a saved record). */
export function checkPart(input: Record<string, unknown>, rules: PartRules): PartCheck {
  const issues: PartIssue[] = [];
  const notes: PartNote[] = [];
  const clean: Record<string, string> = {};
  const err = (field: string, code: string, message: string) =>
    issues.push({ field, code, message, level: "error" });
  const warn = (field: string, code: string, message: string) =>
    issues.push({ field, code, message, level: "warning" });
  const str = (k: string) => cellStr(input[k]);

  // class
  let className = str("class_name");
  const codes = [
    ...new Set((className.match(/ECL_B_[\p{L}\p{N}_]+/giu) ?? []).map((c) => c.toUpperCase())),
  ].sort();
  if (codes.length > 1) {
    err(
      "class_name",
      "class_multi",
      `Class: the cell contains ${codes.length} classes (${codes.join(", ")}) - pick ONE ` +
        "(the 'also:' part of the hint is only a list of other ideas)",
    );
    className = codes[0]!;
  }
  if (rules.classes && className) {
    const [code, problem] = rules.classes.resolve(className, str("desc_en"));
    if (code) {
      if (code !== str("class_name")) clean.class_name = code;
      notes.push({ field: "class_name", text: `${code} = ${rules.classes.keyword(code)}` });
      if (rules.inactive?.classes?.has(code))
        warn("class_name", "class_inactive", `Class ${code} is deactivated in the class list`);
    } else err("class_name", "class", problem);
  }

  // required fields
  for (const k of PART_REQUIRED)
    if (isEmpty(input[k])) err(k, "required", `'${FIELDS[k]?.label ?? k}' is empty`);

  for (const k of ["desc_en", "desc_de"]) {
    const n = [...str(k)].length;
    if (n > 40) err(k, "too_long", `${FIELDS[k]!.label} is longer than 40 characters (${n})`);
  }
  const mfr = str("mfr_part_no");
  if (mfr && /[^\x20-\x7E]/.test(mfr))
    err(
      "mfr_part_no",
      "non_latin",
      "Mfr Part Number contains non-Latin characters (e.g. Japanese) - ask the supplier for the " +
        "Latin part number",
    );

  // Use for
  const lines = str("use_for");
  if (rules.useForRequired && !lines)
    err(
      "use_for",
      "use_for_empty",
      "'Use for' is empty - enter the line(s), e.g. DSM; ECP - or N/A if nothing fits",
    );
  const items = expandLines(lines, rules.toolLines);
  if (items.includes(USE_FOR_NA) && items.length > 1)
    err(
      "use_for",
      "use_for_na",
      `'Use for': N/A cannot be combined with other entries (${items.filter((i) => i !== USE_FOR_NA).join(", ")})` +
        " - use either N/A or lines/names",
    );

  // supplier
  supplierCheck(input, rules, clean, notes, err, warn);

  const lineErrs = checkLines(lines, rules.toolLines);
  for (const m of lineErrs) err("use_for", "use_for_unknown", m);
  if (lines && !lineErrs.length) {
    const text = items.join(", ");
    if (text !== lines) clean.use_for = text;
    const off = items.filter((i) => rules.inactive?.lines?.has(i));
    if (off.length)
      warn("use_for", "use_for_inactive", `Deactivated in the tool line list: ${off.join(", ")}`);
  }
  const useText = items.join(", ");
  if (rules.useForMax && [...useText].length > rules.useForMax)
    err(
      "use_for",
      "use_for_too_long",
      `'Use for' text is ${[...useText].length} characters, SAP allows ${rules.useForMax}: '${useText}' - ` +
        "use fewer lines (or one name like HIRATA for several lines)",
    );

  // material group
  const mg = str("material_group");
  if (mg) {
    const allowed = rules.materialGroups ?? MATERIAL_GROUPS;
    const code = materialGroupCode(mg);
    if (allowed.has(code)) {
      if (code !== mg) clean.material_group = code;
      if (rules.inactive?.groups?.has(code))
        warn("material_group", "material_group_inactive", `Material group ${code} is deactivated`);
    } else
      err(
        "material_group",
        "material_group",
        `material group '${mg}' is not allowed - use one of: ` +
          [...allowed].map(([k, v]) => `${k} ${v}`.trim()).join(", "),
      );
  }
  if (!rules.classes && className && !new RegExp(`^${CLASS_RE.source}$`, "i").test(className.trim()))
    err("class_name", "class_format", "class must look like ECL_B_12345678");

  const cat = str("part_category");
  if (cat && partCategory(cat) === null)
    err("part_category", "part_category", "part category must be 'New part' or 'Consumable'");
  const cty = str("country_origin");
  if (cty) {
    if (!/^[A-Za-z]{2}$/.test(cty))
      err("country_origin", "country", "country of origin must be a 2-letter code (DE, JP, CN ...)");
    else if (cty !== cty.toUpperCase()) clean.country_origin = cty.toUpperCase();
  }
  const comm = str("comm_code");
  if (comm && !/^\d{6,11}$/.test(comm.replace(/ /g, "")))
    err("comm_code", "comm_code", "comm./imp. code must be 6-11 digits");

  for (const [k, label] of [
    ["reorder_point", "reorder point"],
    ["price", "moving price"],
    ["planned_deliv_time", "planned delivery time"],
    ["moq", "MOQ"],
  ] as const) {
    if (isEmpty(input[k])) continue;
    try {
      if (toFloat(input[k])! < 0) err(k, "negative", `${label} must be >= 0`);
    } catch {
      err(k, "not_number", `${label} is not a number`);
    }
  }
  try {
    if (!isEmpty(input.price) && toFloat(input.price) === 0) err("price", "price_zero", "moving price is 0");
  } catch {
    /* reported above */
  }
  for (const k of ["military", "consignment"]) {
    const v = input[k];
    if (typeof v === "string" && v.trim() && !YES_NO.has(norm(v))) err(k, "yes_no", `${k} must be Y or N`);
  }
  return { issues, clean, notes };
}

/** Python part_category(): "new" / "consumable" / null. */
export function partCategory(v: unknown): "new" | "consumable" | null {
  const n = norm(v);
  if (n.startsWith("new") || n.startsWith("neu")) return "new";
  if (n.startsWith("cons") || n.startsWith("verbr")) return "consumable";
  return null;
}

/** Python check_lines: entries not in the tool line list, with "did you mean". */
export function checkLines(text: string, allowed: ToolLines | null): string[] {
  if (!allowed || !text) return [];
  const errs: string[] = [];
  const byName = new Map<string, string>();
  for (const [k, v] of allowed.lines) if (v) byName.set(norm(v).toUpperCase(), k);
  const keys = [...allowed.lines.keys()];
  const sortedChars = (s: string) => [...s].sort().join("");
  for (const ln of expandLines(text, allowed)) {
    if (allowed.lines.has(ln)) continue;
    let close = byName.has(ln) ? [byName.get(ln)!] : [];
    if (!close.length) {
      const near = closeMatches(ln, keys, 3, 0.5);
      const same = near.filter((c) => sortedChars(c) === sortedChars(ln)); // swapped letters (DMS -> DSM) first
      close = [...same, ...near.filter((c) => sortedChars(c) !== sortedChars(ln))];
    }
    errs.push(
      `'${ln}' is not in the Use for list (Tool_lines.xlsx)` +
        (close.length ? ` - did you mean: ${close.join(", ")}?` : ""),
    );
  }
  return errs;
}

function supplierCheck(
  input: Record<string, unknown>,
  rules: PartRules,
  clean: Record<string, string>,
  notes: PartNote[],
  err: (f: string, c: string, m: string) => void,
  warn: (f: string, c: string, m: string) => void,
) {
  const raw = cellStr(input.manufacturer_no);
  const m = /^\s*(\d{4,10})\b/.exec(raw);
  const no = m ? m[1]! : raw;
  const master = rules.suppliers;
  if (!master || !no) return;
  if (no !== raw) clean.manufacturer_no = no;
  const rec = master.get(no);
  const field = "manufacturer_no";
  if (rec && rec.row.name === UNREADABLE_SUPPLIER) {
    notes.push({ field, text: `supplier ${no} exists (name unreadable in the master list)` });
    return;
  }
  if (!rec) {
    const cands = master.find(cellStr(input.manufacturer_name)).slice(0, 3);
    const hint = cands.length
      ? " - " + cands.map((c) => `${c.rec.no} ${c.rec.name} (${c.rec.country})`).join(" / ")
      : "";
    const msg = `SAP supplier no. ${no} is not in the supplier master list${hint}`;
    if (rules.supplierStrict) err(field, "supplier_unknown", msg);
    else {
      warn(field, "supplier_unknown", msg);
      notes.push({ field, text: "WARNING: " + msg });
    }
    return;
  }
  let note = `supplier ${no} = ${rec.name} (${rec.country})`;
  const mname = nameTokens(cellStr(input.manufacturer_name));
  const own = new Set([...nameTokens(rec.name), nameTokens(rec.row.search_term)[0] ?? ""]);
  if (mname.length && !mname.some((w) => own.has(w)))
    note += ` - CHECK: manufacturer name is '${cellStr(input.manufacturer_name)}'`;
  notes.push({ field, text: note });
  if (rec.row.active === false) warn(field, "supplier_inactive", `Supplier ${no} is deactivated`);
}

/**
 * A German / English text that is only a suggestion (not confirmed by a person). Python: "German description is
 * only a SUGGESTION (yellow)" is a problem that stops the row.
 */
export function suggestionIssues(input: Record<string, unknown>): PartIssue[] {
  const out: PartIssue[] = [];
  if (input.de_state === "suggested" && cellStr(input.desc_de))
    out.push({
      field: "desc_de",
      code: "de_suggested",
      level: "error",
      message: "German description is only a SUGGESTION - check it, then confirm or edit it",
    });
  if (input.desc_en_suggested === true && cellStr(input.desc_en))
    out.push({
      field: "desc_en",
      code: "en_suggested",
      level: "error",
      message: "English description is only a SUGGESTION - check it, then confirm or edit it",
    });
  return out;
}

/** Errors only (what blocks "Ready for check"). */
export const blocking = (c: PartCheck) => c.issues.filter((i) => i.level === "error");
