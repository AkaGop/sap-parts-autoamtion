/**
 * Import a reference list from its Excel (or text) file (M2.3): parse -> compare with what is stored ->
 * preview -> apply. Rows missing from the file are deleted (decision 19) unless the user unticks that.
 * Columns are found by their header words, as in the Python tool (decision 47) - no manual mapping.
 */
import { APP_NOTE, BUILTIN_NOTE } from "../seed/glossary-builtin";
import type { RefEntity } from "../domain/reference-config";
import {
  parseCharMap,
  parseClasses,
  parseExchangeRates,
  parseGlossary,
  parseMachineNames,
  parseMaterialGroups,
  parseSupplierAliases,
  parseSuppliers,
  parseToolLines,
  type Workbook,
} from "../domain/reference-parsers";
import { SCHEMA, type FieldDef } from "../domain/schema";
import { validateRecord } from "../domain/validate-record";
import { requireRight, type DataService } from "./data-service";
import { readWorkbook } from "./excel-read";
import { normaliseRef, partUsage, refProblems } from "./reference-service";

type Data = Record<string, unknown>;
type Stored = Data & { id: string; version: number };

export interface Importer {
  /** The file the list usually comes from (shown to the user). */
  file: string;
  accept: string;
  kind: "xlsx" | "text";
  parse(input: { wb?: Workbook; text?: string }): { records: Data[]; skipped: string[] };
}

const xlsx = (file: string, parse: (wb: Workbook) => Data[]): Importer => ({
  file,
  accept: ".xlsx",
  kind: "xlsx",
  parse: ({ wb }) => ({ records: parse(wb!), skipped: [] }),
});

export const IMPORTERS: Record<RefEntity, Importer> = {
  classes: xlsx("Material_Code.xlsx", parseClasses),
  toolLines: {
    file: "Tool_lines.xlsx",
    accept: ".xlsx",
    kind: "xlsx",
    parse: ({ wb }) => parseToolLines(wb!),
  },
  suppliers: xlsx("Supplier_Master_List.xlsx", parseSuppliers),
  supplierAliases: xlsx("Suppliers.xlsx", parseSupplierAliases),
  glossary: xlsx("Glossary_EN_DE.xlsx", parseGlossary),
  materialGroups: xlsx("SP_input_template.xlsx", parseMaterialGroups),
  machineNames: xlsx("Machine_manufacturers.xlsx", parseMachineNames),
  charMap: xlsx("SP_input_template.xlsx", parseCharMap),
  exchangeRates: {
    file: "exchange_rates.txt",
    accept: ".txt,text/plain",
    kind: "text",
    parse: ({ text }) => ({ records: parseExchangeRates(text ?? ""), skipped: [] }),
  },
};

/** The field that identifies a row across imports: the unique field, else the title (glossary: English). */
export function keyField(entity: RefEntity): string {
  const fields: Record<string, FieldDef> = SCHEMA[entity].fields;
  return Object.keys(fields).find((k) => fields[k]!.unique) ?? SCHEMA[entity].title;
}
const keyOf = (field: string, row: Data) =>
  String(row[field] ?? "")
    .trim()
    .toLowerCase();
/** Glossary: a learned pair and a glossary term may have the same English (two lists in the Python tool). */
const rowKey = (entity: RefEntity, field: string, row: Data) =>
  (entity === "glossary" && row.source === "learned" ? "learned:" : "") + keyOf(field, row);
/** Glossary terms of the Python tool / the app that are not in the Excel file: an import never removes them. */
const KEPT_NOTES = new Set([BUILTIN_NOTE, APP_NOTE]);

export interface ImportChange {
  key: string;
  before: Stored;
  after: Data;
  fields: Record<string, [unknown, unknown]>;
}

export interface ImportPreview {
  entity: RefEntity;
  fileName: string;
  size: number;
  sha256: string;
  added: Data[];
  changed: ImportChange[];
  unchanged: number;
  /** Not in the file and not used by parts: deleted. */
  removed: Stored[];
  /** Not in the file but used by parts: deactivated instead (decision 50). Already inactive rows are left out. */
  deactivate: Stored[];
  skipped: string[];
  /** Row problems: nothing can be imported while there are any. Row = line in the file (header = 1). */
  problems: { row: number; field: string; message: string }[];
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Compare parsed rows with the stored list. Pure apart from reading `existing`. */
export function compareImport(
  entity: RefEntity,
  incoming: Data[],
  existing: Stored[],
  supplierNos?: Set<string>,
): Pick<ImportPreview, "added" | "changed" | "unchanged" | "removed" | "problems"> {
  // (rows used by parts are split off from `removed` in previewImport)
  const kf = keyField(entity);
  const fields = Object.keys(SCHEMA[entity].fields);
  const rows = incoming.map((r) => {
    const clean = normaliseRef(entity, r);
    for (const f of fields) if (!(f in clean)) clean[f] = null;
    return clean;
  });
  const problems: ImportPreview["problems"] = [];
  const seen = new Map<string, number>();
  rows.forEach((row, i) => {
    const line = i + 2;
    for (const p of validateRecord(entity, row)) problems.push({ row: line, ...p });
    for (const p of refProblems(entity, row, rows)) problems.push({ row: line, ...p });
    const k = rowKey(entity, kf, row);
    if (k && seen.has(k))
      problems.push({ row: line, field: kf, message: `“${String(row[kf])}” is also in row ${seen.get(k)}` });
    else if (k) seen.set(k, line);
    if (
      entity === "supplierAliases" &&
      supplierNos &&
      row.supplier_no &&
      !supplierNos.has(String(row.supplier_no))
    )
      problems.push({
        row: line,
        field: "supplier_no",
        message: `Supplier ${String(row.supplier_no)} is not in the master list`,
      });
  });
  // Rules that compare rows with each other report every row; keep each message once per row.
  const uniq = [...new Map(problems.map((p) => [`${p.row}|${p.field}|${p.message}`, p])).values()];

  const byKey = new Map(existing.map((e) => [rowKey(entity, kf, e), e]));
  const added: Data[] = [];
  const changed: ImportChange[] = [];
  let unchanged = 0;
  const matched = new Set<string>();
  for (const row of rows) {
    const k = rowKey(entity, kf, row);
    const before = byKey.get(k);
    if (!before) {
      added.push(row);
      continue;
    }
    matched.add(before.id);
    const diff: Record<string, [unknown, unknown]> = {};
    for (const f of fields) if (!same(before[f], row[f])) diff[f] = [before[f] ?? null, row[f] ?? null];
    if (Object.keys(diff).length) changed.push({ key: String(row[kf]), before, after: row, fields: diff });
    else unchanged++;
  }
  const removed = existing.filter(
    (e) => !matched.has(e.id) && !(entity === "glossary" && KEPT_NOTES.has(String(e.note ?? ""))),
  );
  return { added, changed, unchanged, removed, problems: uniq };
}

async function sha256(bytes: Uint8Array): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", bytes as unknown as ArrayBuffer);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Read the file and build the preview. Throws with a clear message when the file is not the right one. */
export async function previewImport(
  ds: DataService,
  entity: RefEntity,
  file: { name: string; bytes: Uint8Array },
): Promise<ImportPreview> {
  const imp = IMPORTERS[entity];
  let parsed: { records: Data[]; skipped: string[] };
  try {
    parsed =
      imp.kind === "text"
        ? imp.parse({ text: new TextDecoder("utf-8").decode(file.bytes) })
        : imp.parse({ wb: await readWorkbook(file.bytes) });
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    throw new Error(`${file.name} cannot be read as ${imp.file}: ${why}`);
  }
  if (!parsed.records.length) throw new Error(`${file.name}: no rows found (expected ${imp.file})`);
  const existing = (await ds.repo(entity).all()) as unknown as Stored[];
  const supplierNos =
    entity === "supplierAliases"
      ? new Set((await ds.repo("suppliers").all()).map((s) => s.supplier_no))
      : undefined;
  const cmp = compareImport(entity, parsed.records, existing, supplierNos);
  const usage = await partUsage(ds, entity);
  const kf = keyField(entity);
  const used = (r: Stored) =>
    entity !== "toolLines" || r.kind !== "group" ? (usage.get(keyOf(kf, r)) ?? 0) > 0 : false;
  return {
    entity,
    fileName: file.name,
    size: file.bytes.length,
    sha256: await sha256(file.bytes),
    skipped: parsed.skipped,
    ...cmp,
    removed: cmp.removed.filter((r) => !used(r)),
    deactivate: cmp.removed.filter((r) => used(r) && r.active !== false),
  };
}

export interface ImportResult {
  added: number;
  changed: number;
  removed: number;
  deactivated: number;
}

/**
 * Apply a preview. New rows in one go, changes and deletions one by one (each with its audit entry and
 * version check), then one "import" audit entry with the file name, size and SHA-256 (decision 48).
 * Stops at the first conflict; running the import again finishes it (it only applies what still differs).
 */
export async function applyImport(
  ds: DataService,
  p: ImportPreview,
  opts: { deleteMissing: boolean },
): Promise<ImportResult> {
  requireRight(ds, "ref.import", p.entity);
  if (p.problems.length) throw new Error("The file has problems - fix them and import again");
  const repo = ds.repo(p.entity);
  if (p.added.length) await repo.bulkCreate(p.added);
  for (const c of p.changed) await repo.update(c.before.id, c.after, c.before.version);
  const removed = opts.deleteMissing ? p.removed : [];
  const deactivate = opts.deleteMissing ? p.deactivate : [];
  for (const r of removed) await repo.remove(r.id, r.version);
  for (const r of deactivate) await repo.update(r.id, { active: false }, r.version);
  const result = {
    added: p.added.length,
    changed: p.changed.length,
    removed: removed.length,
    deactivated: deactivate.length,
  };
  await ds.log({
    entity: p.entity,
    record_id: "*",
    action: "import",
    summary: `Imported ${p.fileName}: ${result.added} new, ${result.changed} changed, ${result.removed} deleted, ${result.deactivated ? `${result.deactivated} deactivated, ` : ""}${p.unchanged} unchanged`,
    changes: {
      file: [null, p.fileName],
      size: [null, p.size],
      sha256: [null, p.sha256],
      ...(opts.deleteMissing || !(p.removed.length + p.deactivate.length)
        ? {}
        : { kept_missing: [null, p.removed.length + p.deactivate.length] }),
    },
  });
  return result;
}
