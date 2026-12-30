/**
 * Every app setting in one place: key, type, default, validation (decisions 10, 21, 22, 126, 130; 5 of the first 19 are
 * left since decision 125, the others are in fixed-values.ts).
 *
 * Where a value is stored:
 *  - store "app":     one row in SAP_Settings (key -> JSON value).
 *  - store "profile": a value of the SAP profile (= the Defaults sheet of SP_input_template), as text ("Y"/"N",
 *                     "C48;P50"); `encode`/`decode` convert.
 *
 * Labels and help texts live in i18n/en.ts as `setting.<key>.label` / `setting.<key>.help` (test enforces it).
 */
import { FIXED_PROFILE } from "./fixed-values";

export type SettingValue = boolean | string | string[] | null;

interface Base {
  key: string;
  store: "app" | "profile";
  /** Name in the SAP profile / Defaults sheet (store "profile" only). */
  profileKey?: string;
}
export type SettingDef = Base &
  (
    | { kind: "bool"; default: boolean }
    | { kind: "choice"; default: string; options: readonly string[] }
    | { kind: "list"; default: string[]; options: readonly string[]; optional?: boolean }
  );

export const SAP_SYSTEMS = ["C48", "P50"] as const;

export const SETTINGS: readonly SettingDef[] = [
  { key: "workflow.fillIn", store: "app", kind: "choice", options: ["APP", "EXCEL"], default: "APP" },
  { key: "workflow.robot", store: "app", kind: "bool", default: false },
  { key: "workflow.robotWay", store: "app", kind: "choice", options: ["FLOW", "FOLDER"], default: "FLOW" },
  {
    key: "checks.supplierStrict",
    store: "profile",
    profileKey: "supplier_master_strict",
    kind: "bool",
    default: true,
  },
  {
    key: "export.allowedSystems",
    store: "profile",
    profileKey: "allowed_systems",
    kind: "list",
    default: [],
    options: SAP_SYSTEMS,
    optional: true,
  },
  {
    key: "masterList.systems",
    store: "profile",
    profileKey: "master_list_systems",
    kind: "list",
    default: ["P50"],
    options: SAP_SYSTEMS,
  },
  // LONG_DELIVERY_DAYS in list-stats.ts
  {
    key: "dashboard.longDelivery",
    store: "app",
    kind: "choice",
    options: ["30", "45", "60", "90"],
    default: "60",
  },
];

export const SETTING_BY_KEY: ReadonlyMap<string, SettingDef> = new Map(SETTINGS.map((s) => [s.key, s]));
/**
 * Profile keys the SAP profile editor leaves out: settings, values that are fixed now, and the machine names that
 * moved to Reference data. Old profiles and backups still have them.
 */
export const PROFILE_KEYS_IN_SETTINGS: ReadonlySet<string> = new Set([
  ...SETTINGS.flatMap((s) => (s.profileKey ? [s.profileKey] : [])),
  ...Object.keys(FIXED_PROFILE),
  "machine_manufacturer_names",
]);

export function settingDef(key: string): SettingDef {
  const def = SETTING_BY_KEY.get(key);
  if (!def) throw new Error(`Unknown setting "${key}"`);
  return def;
}

/** null = valid; otherwise a message for the user. */
export function validateSetting(def: SettingDef, value: unknown): string | null {
  switch (def.kind) {
    case "bool":
      return typeof value === "boolean" ? null : "Choose on or off";
    case "choice":
      return typeof value === "string" && def.options.includes(value)
        ? null
        : `Choose one of: ${def.options.join(", ")}`;
    case "list": {
      if (!Array.isArray(value) || value.some((x) => typeof x !== "string")) return "Enter a list";
      if (!value.length) return def.optional ? null : "Enter at least one value";
      const bad = value.find((x) => !def.options.includes(x));
      if (bad !== undefined) return `"${bad}" is not valid (${def.options.join(" or ")})`;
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
      break;
    case "choice":
      value = s.toUpperCase().replace(/ /g, "_");
      break;
    case "list":
      value = s
        .toUpperCase()
        .split(/[;,\s]+/)
        .filter(Boolean);
      break;
  }
  return validateSetting(def, value) ? { value: def.default, invalid: true } : { value, invalid: false };
}

/** Typed value -> profile text. */
export function encodeProfile(def: SettingDef, value: SettingValue): string {
  if (def.kind === "bool") return value ? "Y" : "N";
  if (def.kind === "list") return (value as string[]).join(";");
  return String(value ?? "");
}
