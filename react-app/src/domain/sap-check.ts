/**
 * Check against SAP (M15.1, decision 122): the app's parts next to a list exported from SAP (MB52, stock per material and
 * storage location). Read-only: it finds differences and never changes a part. Another export (MM60) needs only its
 * column names here; the comparison does not care where the rows come from.
 */
import type { Rows } from "./reference-parsers";

export type CheckField =
  | "matnr"
  | "description"
  | "plant"
  | "location"
  | "group"
  | "unrestricted"
  | "quality"
  | "blocked"
  | "value"
  | "currency"
  | "deleted";

/** The headers of MB52 in English and German, long and short. Only `matnr` and `description` have to be there. */
export const CHECK_COLUMNS: { field: CheckField; required?: true; names: string[] }[] = [
  {
    field: "matnr",
    required: true,
    names: ["Material", "Material Number", "Material No.", "Materialnummer"],
  },
  {
    field: "description",
    required: true,
    names: ["Material Description", "Description", "Materialkurztext", "Material short text"],
  },
  { field: "plant", names: ["Plant", "Plnt", "Werk"] },
  { field: "location", names: ["Storage Location", "SLoc", "Stor. Loc.", "Lagerort", "LOrt"] },
  { field: "group", names: ["Material Group", "Matl Group", "Mat. Group", "Warengruppe", "Warengrp."] },
  { field: "unrestricted", names: ["Unrestricted", "Unrestricted-use", "Unrestr.", "Frei verwendbar"] },
  { field: "quality", names: ["In Quality Insp.", "Quality Inspection", "In Qualitätsprüfung"] },
  { field: "blocked", names: ["Blocked", "Blocked Stock", "Gesperrt"] },
  { field: "value", names: ["Value Unrestricted", "Total Value", "Stock Value", "Wert frei verwendbar"] },
  { field: "currency", names: ["Currency", "Crcy", "Währung", "Währg"] },
  {
    field: "deleted",
    names: [
      "DF stor. loc. level",
      "DF at Client Level",
      "Deletion Flag",
      "Löschvormerkung",
      "LVorm Lagerort",
    ],
  },
];

export type ColumnMap = Partial<Record<CheckField, number>>;

export interface FoundTable {
  /** the row with the headers; the data starts below */
  headerRow: number;
  headers: string[];
  map: ColumnMap;
}

const plain = (s: unknown) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
const text = (v: unknown) => String(v ?? "").trim();

/** The header row: the one of the first 40 that names most columns. null = no row names a material number. */
export function findTable(rows: Rows): FoundTable | null {
  let best: FoundTable | null = null;
  rows.slice(0, 40).forEach((row, headerRow) => {
    const headers = row.map(text);
    const keys = headers.map(plain);
    const map: ColumnMap = {};
    for (const { field, names } of CHECK_COLUMNS) {
      const at = names.map((n) => keys.indexOf(plain(n))).find((i) => i >= 0);
      if (at !== undefined) map[field] = at;
    }
    if (map.matnr === undefined) return;
    if (!best || Object.keys(map).length > Object.keys(best.map).length) best = { headerRow, headers, map };
  });
  return best;
}

/** Nothing recognised: the first row with several texts, so that a person can say which column is which. */
export function guessHeader(rows: Rows): FoundTable {
  const at = rows.findIndex((r) => r.filter((c) => typeof c === "string" && c.trim()).length >= 2);
  const headerRow = Math.max(0, at);
  return { headerRow, headers: (rows[headerRow] ?? []).map(text), map: {} };
}

/** Columns that were chosen by name last time win over the known names. */
export function withChosen(t: FoundTable, chosen: Partial<Record<CheckField, string>>): FoundTable {
  const map = { ...t.map };
  for (const [field, header] of Object.entries(chosen) as [CheckField, string][]) {
    const at = t.headers.findIndex((h) => plain(h) === plain(header));
    if (at >= 0) map[field] = at;
  }
  return { ...t, map };
}

/** "000000006022790", 6022790 and "6022790 " are one material. */
export const matnrKey = (v: unknown) =>
  text(v)
    .replace(/[^\p{L}\p{N}]+/gu, "")
    .toUpperCase()
    .replace(/^0+(?=.)/, "");

/** 1234.5, "1,234.50", "1.234,50" and SAP's "12.00-" */
export function sapNumber(v: unknown): number {
  if (typeof v === "number") return v;
  let s = text(v).replace(/\s/g, "");
  const minus = s.endsWith("-") || s.startsWith("-");
  s = s.replace(/-/g, "");
  if (s.lastIndexOf(",") > s.lastIndexOf(".")) {
    // "1,234" is a thousand; "1,5" and "1.234,50" have a decimal comma
    s = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, "") : s.replace(/\./g, "").replace(",", ".");
  } else s = s.replace(/,/g, "");
  const n = Number(s);
  return s && Number.isFinite(n) ? (minus ? -n : n) : 0;
}

export interface SapMaterial {
  matnr: string;
  description: string;
  group: string;
  locations: string[];
  /** all stock: free, in quality inspection, blocked */
  stock: number;
  value: number;
  currency: string;
  /** value / free stock; null without stock */
  price: number | null;
  /** marked for deletion at every storage location */
  deleted: boolean;
}

export interface SapList {
  materials: SapMaterial[];
  /** rows of other plants, not looked at */
  otherPlants: number;
}

const cents = (n: number) => Math.round(n * 100) / 100;

/** The rows below the header, one entry per material. Totals and empty rows are left out. */
export function readSapList(rows: Rows, table: FoundTable, plant: string): SapList {
  const { map } = table;
  const found = new Map<string, SapMaterial & { free: number }>();
  let otherPlants = 0;
  for (const row of rows.slice(table.headerRow + 1)) {
    const at = (f: CheckField) => (map[f] === undefined ? undefined : row[map[f]]);
    const key = matnrKey(at("matnr"));
    if (!/\d/.test(key)) continue;
    if (text(at("plant")) && matnrKey(at("plant")) !== matnrKey(plant)) {
      otherPlants++;
      continue;
    }
    const m = found.get(key) ?? {
      matnr: key,
      description: text(at("description")),
      group: text(at("group")),
      locations: [],
      stock: 0,
      value: 0,
      currency: text(at("currency")),
      price: null,
      deleted: true,
      free: 0,
    };
    const location = text(at("location"));
    if (location && !m.locations.includes(location)) m.locations.push(location);
    const free = sapNumber(at("unrestricted"));
    m.free += free;
    m.stock += free + sapNumber(at("quality")) + sapNumber(at("blocked"));
    m.value += sapNumber(at("value"));
    m.deleted &&= !!text(at("deleted"));
    found.set(key, m);
  }
  const materials = [...found.values()].map(({ free, ...m }) => ({
    ...m,
    value: cents(m.value),
    price: free > 0 && m.value > 0 ? cents(m.value / free) : null,
  }));
  return { materials, otherPlants };
}

export interface CheckPart {
  id: string;
  status: string;
  sap_system: string;
  sap_matnr?: string | null;
  desc_en?: string | null;
  desc_de?: string | null;
  material_group?: string | null;
  handover_batch_id?: string | null;
}

export interface Difference {
  part: CheckPart;
  material: SapMaterial;
  field: "description" | "group";
  app: string;
  sap: string;
}

export interface CheckResult {
  /** created in the app, but not in SAP, or marked for deletion there */
  missing: { part: CheckPart; deleted: boolean }[];
  /** in SAP; neither a part of the app nor in the master list */
  unknown: SapMaterial[];
  different: Difference[];
  /** not created as far as the app knows, but SAP has a material the app does not know with the same description */
  waiting: { part: CheckPart; material: SapMaterial }[];
  /** the app's own parts with their stock */
  stock: { part: CheckPart; material: SapMaterial }[];
  /** more than half of the created parts are missing: the export was probably cut by its selection */
  incomplete: boolean;
}

/** SAP keeps 40 characters; signs and capitals do not count as a difference. */
const descKey = (s: string | null | undefined) => plain(text(s).slice(0, 40));
/** "3602 - Pneumatics" -> "3602" */
const groupKey = (s: string | null | undefined) => matnrKey(/^\s*\w+/.exec(s ?? "")?.[0]);

/** The app against SAP. Only P50 counts: C48 is for tests. */
export function compareWithSap(
  materials: readonly SapMaterial[],
  parts: readonly CheckPart[],
  masterNumbers: readonly (string | null | undefined)[],
): CheckResult {
  const inSap = new Map(materials.map((m) => [m.matnr, m]));
  const real = parts.filter((p) => p.sap_system === "P50");
  const created = real.filter((p) => p.status === "created" && p.sap_matnr);
  const known = new Set([...created.map((p) => p.sap_matnr), ...masterNumbers].map(matnrKey));
  const out: CheckResult = {
    missing: [],
    unknown: materials.filter((m) => !known.has(m.matnr) && !m.deleted),
    different: [],
    waiting: [],
    stock: [],
    incomplete: false,
  };
  for (const part of created) {
    const material = inSap.get(matnrKey(part.sap_matnr));
    if (!material || material.deleted) {
      out.missing.push({ part, deleted: !!material });
      continue;
    }
    out.stock.push({ part, material });
    const sap = descKey(material.description);
    // the list has the language of the SAP logon
    if (sap && sap !== descKey(part.desc_en) && sap !== descKey(part.desc_de))
      out.different.push({
        part,
        material,
        field: "description",
        app: text(part.desc_en),
        sap: material.description,
      });
    if (material.group && part.material_group && groupKey(material.group) !== groupKey(part.material_group))
      out.different.push({
        part,
        material,
        field: "group",
        app: text(part.material_group),
        sap: material.group,
      });
  }
  const byText = new Map(out.unknown.map((m) => [descKey(m.description), m]));
  for (const part of real) {
    // sent to SAP, or refused after it was sent: SAP may have saved it all the same
    if (part.status !== "in_handover" && !(part.status === "ready_for_sap" && part.handover_batch_id))
      continue;
    const material = [part.desc_en, part.desc_de].map(descKey).flatMap((k) => (k && byText.get(k)) || [])[0];
    if (material) out.waiting.push({ part, material });
  }
  out.incomplete = created.length >= 4 && out.missing.filter((m) => !m.deleted).length * 2 > created.length;
  return out;
}

/** What is kept of a check: figures only. */
export interface CheckRun {
  at: string;
  by: string;
  file: string;
  size: number;
  sha256: string;
  materials: number;
  missing: number;
  unknown: number;
  different: number;
  waiting: number;
  incomplete: boolean;
}

export const KEPT_RUNS = 60;

export const daysSince = (at: string, now: Date) =>
  Math.max(0, Math.floor((now.getTime() - Date.parse(at)) / 86_400_000));
