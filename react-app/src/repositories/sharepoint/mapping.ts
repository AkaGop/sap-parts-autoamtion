/**
 * App record <-> SharePoint list item (M7.2, decision 71, as in abf-tracker).
 * Every item stores the complete record in `data_json` (what the app reads back) and mirrors it into the list's
 * own columns (indexes, views, filters, Power BI). The app id is in Title and `app_id` (SharePoint's own ID is
 * never used by the app). File content is not in the item: it lives in the list SAP_Files or in the library
 * SAP_Documents, `data_json` keeps a marker { $file: FileMarker }.
 */
import { SCHEMA, SYSTEM_FIELDS, type EntityDef, type FieldDef } from "../../domain/schema";

/** File content in parts of this many characters (a multi-line text column holds about 63,000). */
export const PART_CHARS = 60_000;
export const FILES_LIST = "SAP_Files";
export const COUNTERS_LIST = "SAP_Counters";

/** Equality filter SharePoint can answer by an index, or null. Choice columns are stored as { Value }: left out. */
export function indexFilter(
  table: string,
  where: Record<string, unknown> = {},
): Record<string, string> | null {
  const { fields } = defOf(table);
  for (const [name, v] of Object.entries(where)) {
    const def = fields[name];
    if (def?.type !== "text" || !def.indexed) continue;
    if (typeof v === "string" && v && v === v.trim() && v.length <= 255) return { [name]: v };
  }
  return null;
}

export interface Column {
  name: string;
  def: FieldDef;
}

const defOf = (table: string): EntityDef => {
  const d = (SCHEMA as Record<string, EntityDef>)[table];
  if (!d) throw new Error(`Unknown list for table ${table}`);
  return d;
};

export const listOf = (table: string) => defOf(table).list;

/** Fields kept in SAP_Files instead of the item. */
export const fileFields = (table: string) =>
  Object.entries(defOf(table).fields)
    .filter(([, d]) => d.file)
    .map(([n]) => n);

/** Fields a Power Automate flow writes into their column (FieldDef.flow): the column wins over data_json. */
export const flowFields = (table: string): Column[] =>
  Object.entries(defOf(table).fields)
    .filter(([, d]) => d.flow)
    .map(([n, d]) => ({ name: n, def: d }));

/** Notes a flow may also hand over in pieces in SAP_Files (too long for one column). */
export const flowNotes = (table: string) =>
  flowFields(table)
    .filter((c) => c.def.type === "note")
    .map((c) => c.name);

/** A column's value as the app keeps it (a choice comes as { Value }), null = empty. */
export function fromColumn(def: FieldDef, v: unknown): unknown {
  if (v === undefined || v === null || v === "") return null;
  if (def.type === "choice") {
    const x = typeof v === "object" ? (v as { Value?: unknown }).Value : v;
    return x === undefined || x === null || x === "" ? null : String(x);
  }
  if (def.type === "datetime") {
    const d = new Date(String(v));
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  return typeof v === "string" ? v : JSON.stringify(v);
}

/** The record with what the flow wrote into its columns (a column the list does not have leaves the record's value). */
export function withFlow(table: string, row: Record<string, unknown>, item: Record<string, unknown>) {
  for (const c of flowFields(table)) if (c.name in item) row[c.name] = fromColumn(c.def, item[c.name]);
  return row;
}

/** The mirror columns of a list: app_id + system fields + the entity's fields without file content. */
export function columnsOf(table: string): Column[] {
  const sys = Object.entries(SYSTEM_FIELDS).map(([n, d]) => ({
    name: n === "id" ? "app_id" : n,
    def: d as FieldDef,
  }));
  const own = Object.entries(defOf(table).fields)
    .filter(([, d]) => !d.file)
    .map(([n, d]) => ({ name: n, def: d }));
  return [...sys, ...own];
}

/** Columns of the two lists the driver adds (files in parts, id counters). */
export const SUPPORT_LISTS: { list: string; description: string; columns: Column[] }[] = [
  {
    list: FILES_LIST,
    description: "File content of quotes, hand-overs and attachments, base64 in parts of 60,000 characters.",
    columns: [
      {
        name: "file_key",
        def: { type: "text", label: "File key (list/id/field)", required: true, indexed: true },
      },
      { name: "rev", def: { type: "number", label: "Revision", required: true } },
      { name: "part_no", def: { type: "number", label: "Part", required: true } },
      { name: "part_count", def: { type: "number", label: "Parts", required: true } },
      { name: "content", def: { type: "note", label: "Content (base64)", required: true } },
    ],
  },
  {
    list: COUNTERS_LIST,
    description: "Claims for readable ids (SP-2026-00042): the lowest SharePoint ID wins a value.",
    columns: [
      { name: "counter", def: { type: "text", label: "Counter", required: true, indexed: true } },
      { name: "value", def: { type: "number", label: "Value", required: true } },
    ],
  },
];

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** One mirror column's value for SharePoint (null = empty). */
export function columnValue(def: FieldDef, v: unknown): unknown {
  if (v === undefined || v === null || v === "") return def.type === "bool" ? false : null;
  switch (def.type) {
    case "note":
      return typeof v === "string" ? v : JSON.stringify(v);
    case "list":
    case "json":
      return JSON.stringify(v);
    case "bool":
      return Boolean(v);
    case "number": {
      const x = typeof v === "string" ? Number(v) : v;
      return isNum(x) ? x : null;
    }
    case "date":
    case "datetime": {
      const d = new Date(String(v));
      if (Number.isNaN(d.getTime())) return null;
      return def.type === "date" ? String(v).slice(0, 10) : d.toISOString();
    }
    case "choice":
      return { Value: String(v) };
    case "text":
      return String(v).slice(0, 255);
  }
}

/** File content in pieces in SAP_Files. */
export type PieceMarker = { rev: number; parts: number; length: number; hash: string };
/** File content in the library SAP_Documents (M15.3): SharePoint's id of the file, and where it is. */
export type LibraryMarker = { lib: string; path: string; length: number; hash: string };
export type FileMarker = PieceMarker | LibraryMarker;

export const inLibrary = (m: FileMarker | null | undefined): m is LibraryMarker => !!m && "lib" in m;

/** Item fields for a record: Title, mirror columns, data_json (file fields replaced by their markers). */
export function toItem(
  table: string,
  row: Record<string, unknown>,
  markers: Record<string, FileMarker | null>,
  mark?: string,
): Record<string, unknown> {
  const stored: Record<string, unknown> = { ...row };
  for (const f of fileFields(table)) stored[f] = markers[f] ? { $file: markers[f] } : null;
  const item: Record<string, unknown> = { Title: String(row.id).slice(0, 255) };
  for (const c of columnsOf(table)) {
    const v = c.name === "app_id" ? row.id : row[c.name];
    if (c.def.flow && c.def.type === "note") {
      // the flow's text lives in its column (or in pieces): never in data_json, and pieces are never written back
      stored[c.name] = null;
      if (typeof v === "string" && v.length > PART_CHARS) continue;
    }
    item[c.name] = columnValue(c.def, v);
  }
  // the mark of this very save: read back afterwards, it tells whether this save or someone else's is stored
  if (mark) stored[MARK] = mark;
  stored[SUM] = sumOf(stored);
  item.data_json = JSON.stringify(stored);
  return item;
}

/** Key in data_json for the mark of a save; not part of the record. */
const MARK = "$save";
/** Key for the checksum of the record: a record edited by hand in SharePoint does not match it any more (M12.4). */
const SUM = "$sum";

/** Not a secret: it finds edits by hand, not a forger who works out the sum again (decision 117: notice, not prevent). */
function sumOf(stored: Record<string, unknown>): string {
  const plain = { ...stored };
  delete plain[MARK];
  delete plain[SUM];
  const text = JSON.stringify(plain);
  return `${text.length.toString(36)}-${hashText(text)}`;
}

/** true = the record is as the app wrote it, false = edited, null = saved before there were checksums. */
export function sumMatches(item: Record<string, unknown>): boolean | null {
  const r = parsed(item);
  return !r || typeof r[SUM] !== "string" ? null : r[SUM] === sumOf(r);
}

/** Columns that do not say what the record says. Long texts are left out: SharePoint may tidy them. */
export function differingColumns(
  table: string,
  item: Record<string, unknown>,
  row: Record<string, unknown>,
): string[] {
  const out: string[] = [];
  for (const { name, def } of columnsOf(table)) {
    if (def.flow || ["note", "json", "list"].includes(def.type) || !(name in item)) continue;
    const want = columnValue(def, name === "app_id" ? row.id : row[name]);
    if (asSeen(def, item[name]) !== asSeen(def, want)) out.push(name);
  }
  return out;
}

/** A column's value in one form, however SharePoint gives it back. */
function asSeen(def: FieldDef, v: unknown): string {
  const x = v && typeof v === "object" && "Value" in v ? (v as { Value?: unknown }).Value : v;
  if (def.type === "bool") return String(x === true || x === 1 || x === "true" || x === "1");
  if (x === null || x === undefined || x === "") return "";
  if (def.type === "number") return String(Math.round(Number(x) * 1e6) / 1e6);
  if (def.type === "date") return String(x).slice(0, 10);
  if (def.type === "datetime") {
    const d = Date.parse(String(x));
    return Number.isNaN(d) ? String(x) : String(Math.floor(d / 1000));
  }
  return String(x).replace(/\s+/g, " ").trim();
}

function parsed(item: Record<string, unknown>): Record<string, unknown> | null {
  const raw = item.data_json;
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    const r = JSON.parse(raw) as unknown;
    return r && typeof r === "object" && "id" in r ? (r as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** The record in an item (file fields still as markers), or null when data_json is missing or broken. */
export function fromItem(item: Record<string, unknown>): Record<string, unknown> | null {
  const r = parsed(item);
  if (r) {
    delete r[MARK];
    delete r[SUM];
  }
  return r;
}

/** The mark of the save an item holds, or null. */
export const savedMark = (item: Record<string, unknown>) => (parsed(item)?.[MARK] as string) ?? null;

/** How often SharePoint has saved this item (its own version history), or null when it does not say. */
export function savesOf(item: Record<string, unknown>): number | null {
  const n = parseInt(String(item["{VersionNumber}"] ?? ""), 10);
  return Number.isNaN(n) ? null : n;
}

export const markerOf = (v: unknown): FileMarker | null =>
  v && typeof v === "object" && "$file" in v ? (v as { $file: FileMarker }).$file : null;

/** FNV-1a 32-bit hash: tells whether file content changed without reading the stored parts. */
export function hashText(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}
