/** Save / delete reference rows: normalise, list rules (reference-config.ts), then the audited repository. */
import { refTable, type RefEntity } from "../domain/reference-config";
import { SCHEMA } from "../domain/schema";
import type { NewRecord, Patch, RecordOf } from "../domain/types";
import { ValidationError } from "../repositories/errors";
import { requireRight, type DataService } from "./data-service";

type Data = Record<string, unknown>;

/** Trim texts (inner spaces kept, as in the files), empty text -> null, upper-case configured fields, lists trimmed and de-duplicated. */
export function normaliseRef(entity: RefEntity, data: Data): Data {
  const cfg = refTable(entity);
  const fields: Record<string, { type: string }> = SCHEMA[entity].fields;
  const out: Data = {};
  for (const [k, def] of Object.entries(fields)) {
    if (!(k in data)) continue;
    let v = data[k];
    if (typeof v === "string") {
      v = v.trim();
      if (cfg?.upper?.includes(k)) v = (v as string).toUpperCase();
      if (v === "") v = null;
    }
    if (def.type === "list" && Array.isArray(v)) {
      const items = (v as unknown[]).map((x) => String(x).trim().toUpperCase()).filter(Boolean);
      v = items.length ? [...new Set(items)] : null;
    }
    out[k] = v;
  }
  return out;
}

export function refProblems(entity: RefEntity, row: Data, others: Data[]) {
  return refTable(entity)?.check?.(row, others) ?? [];
}

export async function saveRef<E extends RefEntity>(
  ds: DataService,
  entity: E,
  data: Data,
  existing?: RecordOf<E>,
): Promise<RecordOf<E>> {
  requireRight(ds, "ref.edit", entity);
  const clean = normaliseRef(entity, data);
  const all = (await ds.repo(entity).all()) as unknown as Data[];
  const others = all.filter((r) => r.id !== existing?.id);
  const merged: Data = { ...(existing ?? {}), ...clean };
  const issues = [...refProblems(entity, merged, [...others, merged])];
  if (entity === "supplierAliases" && typeof merged.supplier_no === "string" && merged.supplier_no) {
    const [sup] = await ds.repo("suppliers").all({ supplier_no: merged.supplier_no });
    if (!sup)
      issues.push({
        field: "supplier_no",
        message: `Supplier ${merged.supplier_no} is not in the supplier master list`,
      });
  }
  if (issues.length) throw new ValidationError(entity, issues);
  const repo = ds.repo(entity);
  return existing
    ? repo.update(existing.id, clean as Patch<E>, existing.version)
    : repo.create(clean as NewRecord<E>);
}

/** Field of a part that refers to each list (decision 50). Lists not named here are not used by parts. */
const PART_REF: Partial<Record<RefEntity, { key: string; codes: (p: Data) => string[] }>> = {
  classes: { key: "class_name", codes: (p) => [String(p.class_name ?? "")] },
  materialGroups: { key: "code", codes: (p) => [String(p.material_group ?? "")] },
  suppliers: { key: "supplier_no", codes: (p) => [String(p.manufacturer_no ?? "")] },
  // A part stores the expanded "Use for" text ("DSM, ECP"), so only lines appear there, never groups.
  toolLines: { key: "code", codes: (p) => String(p.use_for ?? "").split(/[;,\n]+/) },
};

const k = (v: unknown) =>
  String(v ?? "")
    .trim()
    .toLowerCase();

/** key (lower case) -> number of parts that use it, for one list. Empty map for lists parts don't use. */
export async function partUsage(ds: DataService, entity: RefEntity): Promise<Map<string, number>> {
  const ref = PART_REF[entity];
  const out = new Map<string, number>();
  if (!ref) return out;
  for (const part of (await ds.repo("parts").all()) as unknown as Data[])
    for (const c of new Set(ref.codes(part).map(k).filter(Boolean))) out.set(c, (out.get(c) ?? 0) + 1);
  return out;
}

/** How many parts use this row (0 for groups and lists parts don't use). */
export async function refUsage(ds: DataService, entity: RefEntity, row: Data): Promise<number> {
  const ref = PART_REF[entity];
  if (!ref || (entity === "toolLines" && row.kind === "group")) return 0;
  return (await partUsage(ds, entity)).get(k(row[ref.key])) ?? 0;
}

/** A row that parts use cannot be deleted - it is deactivated instead (decision 50). */
export class InUseError extends Error {
  constructor(readonly count: number) {
    super(`Used by ${count} part(s) - deactivate it instead of deleting it`);
    this.name = "InUseError";
  }
}

export async function deactivateRef<E extends RefEntity>(ds: DataService, entity: E, row: RecordOf<E>) {
  return saveRef(ds, entity, { active: false }, row);
}

/** A tool line used by a group cannot be deleted (the group would break). */
export async function deleteRef<E extends RefEntity>(
  ds: DataService,
  entity: E,
  row: RecordOf<E>,
): Promise<void> {
  requireRight(ds, "ref.edit", entity);
  if (entity === "toolLines") {
    const code = String((row as Data).code).toUpperCase();
    const groups = (await ds.repo("toolLines").all()).filter(
      (g) => g.kind === "group" && (g.members ?? []).some((m) => m.toUpperCase() === code),
    );
    if (groups.length)
      throw new ValidationError(entity, [
        { field: "code", message: `${code} is used by the group(s) ${groups.map((g) => g.code).join(", ")}` },
      ]);
  }
  const used = await refUsage(ds, entity, row as unknown as Data);
  if (used) throw new InUseError(used);
  await ds.repo(entity).remove(row.id, row.version);
}
