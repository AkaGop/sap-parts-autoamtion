/**
 * Every app setting in one place: key, group, type, default, validation (decision 10, 21, 22; PLAN M1.1).
 *
 * Where a value is stored:
 *  - store "app":     one row in SAP_Settings (key -> JSON value).
 *  - store "profile": a value of the SAP profile (= the Defaults sheet of SP_input_template). These are rules the
 *                     Python tool also reads, so they stay in the profile and go out with Export for SAP unchanged.
 *                     The profile stores text ("Y"/"N", "3601-3608", "KO"); `encode`/`decode` convert.
 *
 * Labels and help texts live in i18n/en.ts as `setting.<key>.label` / `setting.<key>.help` (test enforces it).
 */

export const SETTING_GROUPS = ["workflow", "checks", "texts", "masterList", "export"] as const;
export type SettingGroup = (typeof SETTING_GROUPS)[number];

export type SettingValue = boolean | number | string | string[] | null;

interface Base {
  key: string;
  group: SettingGroup;
  store: "app" | "profile";
  /** Name in the SAP profile / Defaults sheet (store "profile" only). */
  profileKey?: string;
}
export type SettingDef = Base &
  (
    | { kind: "bool"; default: boolean }
    | { kind: "int"; default: number | null; min: number; max: number; optional?: boolean; unit?: string }
    | { kind: "choice"; default: string; options: readonly string[] }
    | {
        kind: "text";
        default: string;
        maxLength: number;
        optional?: boolean;
        check?: (v: string) => string | null;
      }
    | { kind: "template"; default: string; tokens: readonly string[]; maxLength: number }
    | {
        kind: "list";
        default: string[];
        item: RegExp;
        itemHint: string;
        options?: readonly string[];
        optional?: boolean;
        upper?: boolean;
      }
  );

/** Part fields a PO text template may use: the SP_input_template "Parts" columns (Python PART_COLUMNS). */
export const PO_TEMPLATE_TOKENS = [
  "mfr_part_no",
  "desc_en",
  "desc_de",
  "manufacturer_name",
  "manufacturer_no",
  "base_uom",
  "material_group",
  "class_name",
  "comm_code",
  "country_origin",
  "moq",
  "lines",
] as const;

export const SAP_SYSTEMS = ["C48", "P50"] as const;
export const MOQ_USES = ["NONE", "PO_TEXT", "MIN_LOT_SIZE"] as const;
export const DUPLICATE_MODES = ["WARN", "OFF"] as const;

const MATERIAL_GROUP_SPEC = /^\d{4}(-\d{4})?([;,\s]+\d{4}(-\d{4})?)*$/;
export function checkMaterialGroupSpec(v: string): string | null {
  if (!MATERIAL_GROUP_SPEC.test(v.trim()))
    return "Use 4-digit groups and ranges, e.g. 3601-3608 or 3601;3602";
  for (const m of v.matchAll(/(\d{4})-(\d{4})/g))
    if (Number(m[1]) > Number(m[2])) return `Range ${m[0]} goes backwards`;
  return null;
}

const FILE_NAME_BAD = /[\\/:*?"<>|]/;
export function checkExportFileName(v: string): string | null {
  if (FILE_NAME_BAD.test(v)) return 'A file name cannot contain \\ / : * ? " < > |';
  if (!/\.xlsx$/i.test(v)) return "The file name must end with .xlsx";
  return null;
}

/** "HIRATA MAG=Hirata;TCM=TCM" - every part must be NAME=Value. */
export function checkNameMap(v: string): string | null {
  const parts = v
    .split(";")
    .map((p) => p.trim())
    .filter(Boolean);
  const bad = parts.find((p) => !/^[^=]+=[^=]+$/.test(p));
  return bad ? `"${bad}" must look like NAME=Value` : null;
}

export const SETTINGS: readonly SettingDef[] = [
  // Workflow
  { key: "workflow.approval", group: "workflow", store: "app", kind: "bool", default: false },
  // To-fill Excel (M9.1, decision 84): download / upload of the missing fields as Excel; off = form only
  { key: "workflow.toFillExcel", group: "workflow", store: "app", kind: "bool", default: false },
  {
    key: "workflow.cancelReasonMin",
    group: "workflow",
    store: "app",
    kind: "int",
    default: 5,
    min: 0,
    max: 200,
    unit: "characters",
  },

  // Checks
  {
    key: "checks.useForRequired",
    group: "checks",
    store: "profile",
    profileKey: "use_for_required",
    kind: "bool",
    default: true,
  },
  {
    key: "checks.useForMaxLength",
    group: "checks",
    store: "profile",
    profileKey: "use_for_max_length",
    kind: "int",
    default: 30,
    min: 1,
    max: 132,
    optional: true,
    unit: "characters",
  },
  {
    key: "checks.supplierStrict",
    group: "checks",
    store: "profile",
    profileKey: "supplier_master_strict",
    kind: "bool",
    default: true,
  },
  {
    key: "checks.allowedMaterialGroups",
    group: "checks",
    store: "profile",
    profileKey: "allowed_material_groups",
    kind: "text",
    default: "3601-3608",
    maxLength: 200,
    check: checkMaterialGroupSpec,
  },
  {
    key: "checks.duplicatePartNo",
    group: "checks",
    store: "app",
    kind: "choice",
    default: "WARN",
    options: DUPLICATE_MODES,
  },
  {
    key: "checks.duplicateDescription",
    group: "checks",
    store: "app",
    kind: "choice",
    default: "WARN",
    options: DUPLICATE_MODES,
  },
  {
    key: "checks.similarWords",
    group: "checks",
    store: "app",
    kind: "int",
    default: 2,
    min: 1,
    max: 5,
    unit: "words",
  },

  // Texts
  {
    key: "texts.translateSuggest",
    group: "texts",
    store: "profile",
    profileKey: "translate_de",
    kind: "bool",
    default: true,
  },
  {
    key: "texts.poTextEn",
    group: "texts",
    store: "profile",
    profileKey: "po_text_en_template",
    kind: "template",
    default: "{mfr_part_no}\\n{desc_en}",
    tokens: PO_TEMPLATE_TOKENS,
    maxLength: 500,
  },
  {
    key: "texts.poTextDe",
    group: "texts",
    store: "profile",
    profileKey: "po_text_de_template",
    kind: "template",
    default: "{mfr_part_no}\\n{desc_de}",
    tokens: PO_TEMPLATE_TOKENS,
    maxLength: 500,
  },
  {
    key: "texts.extraLanguages",
    group: "texts",
    store: "profile",
    profileKey: "extra_desc_languages",
    kind: "list",
    default: ["KO"],
    item: /^[A-Z]{2}$/,
    itemHint: "2-letter SAP language keys, e.g. KO",
    optional: true,
    upper: true,
  },
  {
    key: "texts.moqUse",
    group: "texts",
    store: "profile",
    profileKey: "moq_use",
    kind: "choice",
    default: "NONE",
    options: MOQ_USES,
  },

  // Master list
  {
    key: "masterList.systems",
    group: "masterList",
    store: "profile",
    profileKey: "master_list_systems",
    kind: "list",
    default: ["P50"],
    item: /^(C48|P50)$/,
    itemHint: "C48 or P50",
    options: SAP_SYSTEMS,
    upper: true,
  },
  {
    key: "masterList.machineNames",
    group: "masterList",
    store: "profile",
    profileKey: "machine_manufacturer_names",
    kind: "text",
    default: "HIRATA MAG=Hirata;HIRATA=Hirata;TECHSENSE=Techsense;TCM=TCM;MIRLE=Mirle",
    maxLength: 1000,
    optional: true,
    check: checkNameMap,
  },

  // Export for SAP
  {
    key: "export.fileName",
    group: "export",
    store: "app",
    kind: "text",
    default: "SP_input_{date}_{time}_{system}.xlsx",
    maxLength: 120,
    check: checkExportFileName,
  },
  {
    key: "export.allowedSystems",
    group: "export",
    store: "profile",
    profileKey: "allowed_systems",
    kind: "list",
    default: [],
    item: /^(C48|P50)$/,
    itemHint: "C48 or P50",
    options: SAP_SYSTEMS,
    optional: true,
    upper: true,
  },
];

export const SETTING_BY_KEY: ReadonlyMap<string, SettingDef> = new Map(SETTINGS.map((s) => [s.key, s]));
/** Profile keys that the Settings screen owns (the SAP profile editor leaves them out). */
export const PROFILE_KEYS_IN_SETTINGS: ReadonlySet<string> = new Set(
  SETTINGS.flatMap((s) => (s.profileKey ? [s.profileKey] : [])),
);

export function settingDef(key: string): SettingDef {
  const def = SETTING_BY_KEY.get(key);
  if (!def) throw new Error(`Unknown setting "${key}"`);
  return def;
}

/** null = valid; otherwise a message for the user. Checks type, range, choices, length, tokens. */
export function validateSetting(def: SettingDef, value: unknown): string | null {
  switch (def.kind) {
    case "bool":
      return typeof value === "boolean" ? null : "Choose on or off";
    case "int": {
      if (value === null || value === undefined) return def.optional ? null : "Enter a number";
      if (typeof value !== "number" || !Number.isInteger(value)) return "Enter a whole number";
      if (value < def.min || value > def.max) return `Enter a number from ${def.min} to ${def.max}`;
      return null;
    }
    case "choice":
      return typeof value === "string" && def.options.includes(value)
        ? null
        : `Choose one of: ${def.options.join(", ")}`;
    case "text": {
      if (typeof value !== "string") return "Enter a text";
      const v = value.trim();
      if (!v) return def.optional ? null : "This cannot be empty";
      if (v.length > def.maxLength) return `At most ${def.maxLength} characters`;
      return def.check ? def.check(v) : null;
    }
    case "template": {
      if (typeof value !== "string" || !value.trim()) return "This cannot be empty";
      if (value.length > def.maxLength) return `At most ${def.maxLength} characters`;
      // Same rules as Python str.format: {name} only, braces balanced, names known.
      const stripped = value.replace(/\{([a-z_]+)\}/g, "");
      if (/[{}]/.test(stripped)) return "Use placeholders like {mfr_part_no}; braces must be in pairs";
      const unknown = [...value.matchAll(/\{([a-z_]+)\}/g)]
        .map((m) => m[1] ?? "")
        .filter((n) => !def.tokens.includes(n));
      return unknown.length ? `Unknown placeholder: {${unknown.join("}, {")}}` : null;
    }
    case "list": {
      if (!Array.isArray(value) || value.some((x) => typeof x !== "string")) return "Enter a list";
      if (!value.length) return def.optional ? null : "Enter at least one value";
      const bad = value.find((x) => !def.item.test(x));
      if (bad !== undefined) return `"${bad}" is not valid (${def.itemHint})`;
      if (new Set(value).size !== value.length) return "A value is listed twice";
      return null;
    }
  }
}

/** Profile text -> typed value. Unknown/invalid text -> { value: default, invalid: true }. */
export function decodeProfile(
  def: SettingDef,
  raw: string | undefined,
): { value: SettingValue; invalid: boolean } {
  const s = (raw ?? "").trim();
  let value: SettingValue;
  switch (def.kind) {
    case "bool":
      value = /^(y|yes|j|ja|true|1|x)$/i.test(s) ? true : /^(n|no|nein|false|0|)$/i.test(s) ? false : null;
      if (value === null) return { value: def.default, invalid: true };
      break;
    case "int":
      value = s === "" ? null : /^-?\d+$/.test(s) ? Number(s) : NaN;
      break;
    case "choice":
      value = s.toUpperCase().replace(/ /g, "_");
      break;
    case "list":
      value = s
        .split(/[;,\s]+/)
        .map((x) => (def.upper ? x.toUpperCase() : x))
        .filter(Boolean);
      break;
    default:
      value = raw ?? "";
  }
  return validateSetting(def, value) === null
    ? { value, invalid: false }
    : { value: def.default, invalid: true };
}

/** Typed value -> profile text, as the Python tool reads it. */
export function encodeProfile(def: SettingDef, value: SettingValue): string {
  if (def.kind === "bool") return value ? "Y" : "N";
  if (def.kind === "int") return value === null ? "" : String(value);
  if (def.kind === "list") return (value as string[]).join(";");
  return String(value ?? "");
}

/** Normalise what the user typed (trim, upper-case lists) before validating. */
export function normaliseSetting(def: SettingDef, value: SettingValue): SettingValue {
  if (def.kind === "text" && typeof value === "string") return value.trim();
  if (def.kind === "list" && Array.isArray(value))
    return value.map((x) => (def.upper ? x.trim().toUpperCase() : x.trim())).filter(Boolean);
  return value;
}
