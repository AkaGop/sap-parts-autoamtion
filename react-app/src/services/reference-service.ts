/** Save / delete reference rows: normalise, list rules (reference-config.ts), then the audited repository. */
import { refTable, type RefEntity } from "../domain/reference-config";
import { SCHEMA } from "../domain/schema";
import type { RecordOf } from "../domain/types";
import { ValidationError } from "../repositories/errors";
import type { DataService } from "./data-service";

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
  return existing ? repo.update(existing.id, clean as never, existing.version) : repo.create(clean as never);
}

/** A tool line used by a group cannot be deleted (the group would break). */
export async function deleteRef<E extends RefEntity>(
  ds: DataService,
  entity: E,
  row: RecordOf<E>,
): Promise<void> {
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
  await ds.repo(entity).remove(row.id, row.version);
}
