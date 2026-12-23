/**
 * Delete all parts and quotes (M9.8, decision 94; local mode): the app starts empty again. Reference data, SAP
 * profile, settings, roles, users and the audit log stay. There is no backup and no way back.
 */
import type { Permission } from "../domain/permissions";
import type { RecordOf } from "../domain/types";
import { LOCKED_STATUSES } from "../domain/workflow";
import type { EntityName } from "../domain/schema";
import { ValidationError } from "../repositories/errors";
import type { DataService } from "./data-service";

/** What is deleted, what depends on something else first. */
export const WORK_LISTS = [
  "quoteLines",
  "quotes",
  "attachments",
  "handovers",
  "parts",
] as const satisfies readonly EntityName[];

/** Takes parts out of their SAP runs; a run left without parts is deleted. */
async function dropFromRuns(ds: DataService, partIds: ReadonlySet<string>) {
  for (const run of await ds.repo("handovers").all()) {
    const ids = (run.part_ids ?? []).filter((id) => !partIds.has(id));
    if (ids.length === (run.part_ids ?? []).length) continue;
    if (!ids.length) {
      await ds.repo("handovers").remove(run.id, run.version);
      continue;
    }
    const rows = Array.isArray(run.result_rows) ? (run.result_rows as { part_id?: string | null }[]) : null;
    const kept = rows?.filter((r) => !r.part_id || !partIds.has(r.part_id));
    await ds
      .repo("handovers")
      .update(run.id, { part_ids: ids, ...(kept ? { result_rows: kept } : {}) }, run.version);
  }
}

/**
 * Deletes parts that are not created in SAP: their attachments, their place in SAP runs, the part. Parts created
 * in SAP are never deleted here (decision 110). Each step can be repeated after a stop.
 */
export async function removeParts(ds: DataService, parts: readonly RecordOf<"parts">[]): Promise<number> {
  const gone = parts.filter((p) => !LOCKED_STATUSES.has(p.status));
  await dropFromRuns(ds, new Set(gone.map((p) => p.id)));
  for (const p of gone) {
    for (const a of await ds.repo("attachments").all({ part_id: p.id }))
      await ds.repo("attachments").remove(a.id, a.version);
    await ds.repo("parts").remove(p.id, p.version);
  }
  return gone.length;
}

/** Parts not created in SAP whose quote is gone (left from deletes before decision 110), or that have none. */
export async function partsWithoutQuote(ds: DataService) {
  const [parts, quotes] = await Promise.all([ds.repo("parts").all(), ds.repo("quotes").all()]);
  const known = new Set(quotes.map((q) => q.id));
  return parts.filter((p) => !LOCKED_STATUSES.has(p.status) && !(p.quote_id && known.has(p.quote_id)));
}

/** Settings > Data > Clean up: deletes the parts without a quote. */
export async function cleanUpParts(ds: DataService, can: (p: Permission) => boolean): Promise<number> {
  if (!can("settings.edit"))
    throw new ValidationError("parts", [
      { field: "status", message: 'You do not have the right "settings.edit"' },
    ]);
  const n = await removeParts(ds, await partsWithoutQuote(ds));
  await ds.cleanUpFiles?.();
  if (n)
    await ds.log({
      entity: "parts",
      record_id: "*",
      action: "delete",
      summary: `Clean up: ${n} part(s) without a quote deleted`,
    });
  return n;
}

export async function deleteWorkData(
  ds: DataService,
  can: (p: Permission) => boolean,
): Promise<{ parts: number; quotes: number }> {
  if (!can("settings.edit"))
    throw new ValidationError("parts", [
      { field: "status", message: 'You do not have the right "settings.edit"' },
    ]);
  const out = { parts: 0, quotes: 0 };
  // rows of the master list that came from a part of the app; rows without a part stay
  for (const r of await ds.repo("masterList").all())
    if (r.part_id) await ds.repo("masterList").remove(r.id, r.version);
  for (const entity of WORK_LISTS) {
    const rows = await ds.repo(entity).all();
    for (const r of rows) await ds.repo(entity).remove(r.id, r.version);
    if (entity === "parts") out.parts = rows.length;
    if (entity === "quotes") out.quotes = rows.length;
  }
  await ds.log({
    entity: "parts",
    record_id: "*",
    action: "delete",
    summary: `All parts and quotes deleted (${out.parts} parts, ${out.quotes} quotes)`,
  });
  return out;
}
