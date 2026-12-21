/**
 * The SAP profile = the Defaults sheet of SP_input_template (decision 33, 39): every SAP default value with its note.
 * Sections follow the MM01 views, so the editor reads like the SAP screens. Rules here are what MM01 / the
 * Python tool accept; values listed in the settings registry are edited on the Settings tabs instead.
 */
import { PROFILE_KEYS_IN_SETTINGS } from "./settings-registry";

export type ProfileValues = Record<string, { value: string; note?: string }>;

export interface ProfileSection {
  id: string;
  keys: readonly string[];
}

/** Order = MM01 order. Every Defaults key is in exactly one section or on the Settings tabs (test enforces it). */
export const PROFILE_SECTIONS: readonly ProfileSection[] = [
  { id: "initial", keys: ["industry_sector", "material_type"] },
  {
    id: "org",
    keys: ["plant", "storage_loc", "warehouse_no", "storage_type", "mrp_profile", "forecast_profile"],
  },
  { id: "basic", keys: ["division", "xplant_status", "item_cat_group"] },
  {
    id: "classification",
    keys: ["class_status_fallback", "clear_rejected_char_values", "class_material_group"],
  },
  { id: "purchasing", keys: ["purchasing_group", "plant_status", "batch_managed", "purch_value_key"] },
  {
    id: "mrp",
    keys: [
      "mrp_type",
      "mrp_controller",
      "lot_size",
      "rounding_value",
      "consignment_special_proc",
      "prod_stor_loc",
      "ep_stor_loc",
      "stock_det_grp",
      "availability_check",
    ],
  },
  { id: "forecast", keys: ["hist_periods", "forecast_periods"] },
  {
    id: "plantWm",
    keys: ["profit_center", "stock_removal", "stock_placement", "storage_section_ind"],
  },
  {
    id: "accounting",
    keys: [
      "valuation_category",
      "price_control",
      "val_class_new",
      "val_class_consumable",
      "do_not_cost",
      "origin_group",
      "material_origin",
    ],
  },
  {
    id: "valuation",
    keys: [
      "new_val_type",
      "new_price_control",
      "unv_val_type",
      "unv_price_control",
      "unv_val_class_new",
      "unv_val_class_consumable",
      "unv_standard_price",
    ],
  },
  {
    id: "user",
    keys: ["date_format", "decimal_separator", "de_language_name", "views_main", "views_valuation"],
  },
  {
    id: "python",
    keys: [
      "class_list_file",
      "glossary_file",
      "tool_lines_file",
      "supplier_list_file",
      "supplier_master_file",
      "translate_ollama_url",
      "translate_model",
      "duplicate_check",
      "duplicate_check_part_no",
      "duplicate_check_description",
      "duplicate_check_similar_description",
      "duplicate_max_hits",
      "master_list_file",
      "master_list_sheet",
      "master_list_entries_folder",
      "sap_logon_c48",
      "sap_logon_p50",
    ],
  },
];

/** Python REQUIRED_DEFAULTS: MM01 cannot be filled without these. */
export const REQUIRED_PROFILE_KEYS: ReadonlySet<string> = new Set([
  "industry_sector",
  "material_type",
  "plant",
  "storage_loc",
  "warehouse_no",
  "storage_type",
  "mrp_profile",
  "forecast_profile",
  "division",
  "xplant_status",
  "item_cat_group",
  "purchasing_group",
  "plant_status",
  "batch_managed",
  "purch_value_key",
  "mrp_type",
  "mrp_controller",
  "lot_size",
  "rounding_value",
  "prod_stor_loc",
  "ep_stor_loc",
  "stock_det_grp",
  "consignment_special_proc",
  "availability_check",
  "hist_periods",
  "forecast_periods",
  "profit_center",
  "stock_removal",
  "stock_placement",
  "storage_section_ind",
  "valuation_category",
  "price_control",
  "val_class_new",
  "val_class_consumable",
  "do_not_cost",
  "origin_group",
  "material_origin",
  "new_val_type",
  "new_price_control",
  "unv_val_type",
  "unv_price_control",
  "unv_val_class_new",
  "unv_val_class_consumable",
  "unv_standard_price",
  "class_status_fallback",
  "views_main",
  "views_valuation",
]);

type Rule =
  | { kind: "yn" }
  | { kind: "choice"; options: readonly string[] }
  | { kind: "int"; min: number; max: number }
  | { kind: "decimal" }
  | { kind: "code"; pattern: RegExp; hint: string }
  | { kind: "text"; max: number };

const YN: Rule = { kind: "yn" };
const PRICE_CONTROL: Rule = { kind: "choice", options: ["S", "V"] };
const VAL_CLASS: Rule = { kind: "code", pattern: /^\d{4}$/, hint: "4 digits, e.g. 3040" };

/** SAP field rules. Anything not listed: free text up to 132 characters (the longest MM01 field the tool fills). */
export const PROFILE_RULES: Readonly<Record<string, Rule>> = {
  plant: { kind: "code", pattern: /^[A-Z0-9]{4}$/, hint: "4 characters, e.g. 0230" },
  storage_loc: { kind: "code", pattern: /^[A-Z0-9]{4}$/, hint: "4 characters, e.g. 023E" },
  prod_stor_loc: { kind: "code", pattern: /^[A-Z0-9]{4}$/, hint: "4 characters, e.g. 023E" },
  ep_stor_loc: { kind: "code", pattern: /^[A-Z0-9]{4}$/, hint: "4 characters, e.g. 023E" },
  warehouse_no: { kind: "code", pattern: /^[A-Z0-9]{3}$/, hint: "3 characters, e.g. 200" },
  storage_type: { kind: "code", pattern: /^[A-Z0-9]{3}$/, hint: "3 characters, e.g. E23" },
  stock_removal: { kind: "code", pattern: /^[A-Z0-9]{3}$/, hint: "3 characters, e.g. E23" },
  stock_placement: { kind: "code", pattern: /^[A-Z0-9]{3}$/, hint: "3 characters, e.g. E23" },
  storage_section_ind: { kind: "code", pattern: /^[A-Z0-9]{3}$/, hint: "3 characters, e.g. 090" },
  purchasing_group: { kind: "code", pattern: /^[A-Z0-9]{3}$/, hint: "3 characters, e.g. 278" },
  mrp_controller: { kind: "code", pattern: /^[A-Z0-9]{3}$/, hint: "3 characters, e.g. V14" },
  division: { kind: "code", pattern: /^[A-Z0-9]{2}$/, hint: "2 characters, e.g. 01" },
  xplant_status: { kind: "code", pattern: /^[A-Z0-9]{2}$/, hint: "2 characters, e.g. 23" },
  plant_status: { kind: "code", pattern: /^[A-Z0-9]{2}$/, hint: "2 characters, e.g. 23" },
  mrp_type: { kind: "code", pattern: /^[A-Z0-9]{2}$/, hint: "2 characters, e.g. VM" },
  lot_size: { kind: "code", pattern: /^[A-Z0-9]{2}$/, hint: "2 characters, e.g. WB" },
  availability_check: { kind: "code", pattern: /^[A-Z0-9]{2}$/, hint: "2 characters, e.g. 01" },
  consignment_special_proc: { kind: "code", pattern: /^[A-Z0-9]{2}$/, hint: "2 characters, e.g. 10" },
  stock_det_grp: { kind: "code", pattern: /^[A-Z0-9]{4}$/, hint: "4 characters, e.g. 0200" },
  item_cat_group: { kind: "code", pattern: /^[A-Z0-9]{4}$/, hint: "4 characters, e.g. NORM" },
  origin_group: { kind: "code", pattern: /^[A-Z0-9]{4}$/, hint: "4 characters, e.g. H005" },
  purch_value_key: { kind: "code", pattern: /^[A-Z0-9]{1,4}$/, hint: "1-4 characters, e.g. 2" },
  valuation_category: { kind: "code", pattern: /^[A-Z0-9]$/, hint: "1 character, e.g. E" },
  class_status_fallback: {
    kind: "code",
    pattern: /^\d?$/,
    hint: "one digit, e.g. 3 (empty = stop the part)",
  },
  views_main: { kind: "text", max: 1000 },
  views_valuation: { kind: "text", max: 1000 },
  profit_center: { kind: "text", max: 10 },
  mrp_profile: { kind: "text", max: 4 },
  forecast_profile: { kind: "text", max: 4 },
  new_val_type: { kind: "text", max: 10 },
  unv_val_type: { kind: "text", max: 10 },
  price_control: PRICE_CONTROL,
  new_price_control: PRICE_CONTROL,
  unv_price_control: PRICE_CONTROL,
  val_class_new: VAL_CLASS,
  val_class_consumable: VAL_CLASS,
  unv_val_class_new: VAL_CLASS,
  unv_val_class_consumable: VAL_CLASS,
  batch_managed: YN,
  do_not_cost: YN,
  material_origin: YN,
  clear_rejected_char_values: YN,
  class_material_group: YN,
  duplicate_check: YN,
  duplicate_check_part_no: { kind: "choice", options: ["STOP", "WARN", "OFF"] },
  duplicate_check_description: { kind: "choice", options: ["STOP", "WARN", "OFF"] },
  duplicate_check_similar_description: { kind: "choice", options: ["STOP", "WARN", "OFF"] },
  duplicate_max_hits: { kind: "int", min: 1, max: 5000 },
  rounding_value: { kind: "decimal" },
  unv_standard_price: { kind: "decimal" },
  hist_periods: { kind: "int", min: 0, max: 999 },
  forecast_periods: { kind: "int", min: 0, max: 999 },
  date_format: {
    kind: "choice",
    options: ["DD.MM.YYYY", "MM/DD/YYYY", "MM-DD-YYYY", "YYYY.MM.DD", "YYYY/MM/DD", "YYYY-MM-DD"],
  },
  decimal_separator: { kind: "choice", options: [",", "."] },
};

export function profileRule(key: string): Rule {
  return PROFILE_RULES[key] ?? { kind: "text", max: 132 };
}

/** The profile keys the SAP profile editor shows (all except those on the Settings tabs). */
export function editorKeys(values: ProfileValues): string[] {
  const known = new Set(PROFILE_SECTIONS.flatMap((s) => s.keys));
  const extra = Object.keys(values).filter((k) => !known.has(k) && !PROFILE_KEYS_IN_SETTINGS.has(k));
  return [...PROFILE_SECTIONS.flatMap((s) => s.keys), ...extra];
}

/** Keys in the stored profile that no section knows (shown under "Other" so nothing is lost). */
export function unknownKeys(values: ProfileValues): string[] {
  const known = new Set(PROFILE_SECTIONS.flatMap((s) => s.keys));
  return Object.keys(values).filter((k) => !known.has(k) && !PROFILE_KEYS_IN_SETTINGS.has(k));
}

/** Notes from the Defaults sheet that say "check!" = value not confirmed yet. */
export const needsCheck = (key: string, item: { value: string; note?: string } | undefined) =>
  /check!/i.test(item?.note ?? "") && !(CONFIRMED[key] && CONFIRMED[key] === item?.value);
/** Proven in SAP: every C48 run until 2026-12-15 used E23 and SAP took it (decision 100). */
const CONFIRMED: Record<string, string> = {
  storage_type: "E23",
  stock_removal: "E23",
  stock_placement: "E23",
};

/** null = OK; otherwise a message. Values are compared as typed (the editor upper-cases codes). */
export function validateProfileValue(key: string, raw: string): string | null {
  const v = raw.trim();
  if (!v) return REQUIRED_PROFILE_KEYS.has(key) ? "SAP needs this value - it cannot be empty" : null;
  const rule = profileRule(key);
  switch (rule.kind) {
    case "yn":
      return /^[YN]$/.test(v) ? null : "Y or N";
    case "choice":
      return rule.options.includes(v) ? null : `One of: ${rule.options.join("  ")}`;
    case "int": {
      if (!/^\d+$/.test(v)) return "A whole number";
      const n = Number(v);
      return n < rule.min || n > rule.max ? `A number from ${rule.min} to ${rule.max}` : null;
    }
    case "decimal":
      return /^\d+([.,]\d+)?$/.test(v) ? null : "A number, e.g. 1 or 0,5";
    case "code":
      return rule.pattern.test(v) ? null : rule.hint;
    case "text":
      return v.length > rule.max ? `At most ${rule.max} characters` : null;
  }
}

/** Codes are upper-case in SAP; Y/N too. Free text is only trimmed. */
export function normaliseProfileValue(key: string, raw: string): string {
  const rule = profileRule(key);
  const v = raw.trim();
  return rule.kind === "code" || rule.kind === "yn" ? v.toUpperCase() : v;
}

export function validateProfile(values: ProfileValues): { key: string; message: string }[] {
  const out: { key: string; message: string }[] = [];
  for (const key of REQUIRED_PROFILE_KEYS)
    if (!(key in values)) out.push({ key, message: "SAP needs this value - it is missing" });
  for (const [key, { value }] of Object.entries(values)) {
    if (PROFILE_KEYS_IN_SETTINGS.has(key)) continue; // validated by the settings registry
    const m = validateProfileValue(key, value);
    if (m) out.push({ key, message: m });
  }
  return out;
}
