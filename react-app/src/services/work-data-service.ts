/**
 * Settings > Data > Clean up: deletes parts whose quote is gone, and what belongs to them. Deleting a quote uses the
 * same steps. Parts created in SAP are never deleted here (decision 110).
 */
import type { Permission } from "../domain/permissions";
import type { RecordOf } from "../domain/types";
import { LOCKED_STATUSES } from "../domain/workflow";
import { ValidationError } from "../repositories/errors";
import { eachAtOnce } from "./at-once";
import type { DataService } from "./data-service";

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
  await eachAtOnce(gone, async (p) => {
    for (const a of await ds.repo("attachments").all({ part_id: p.id }))
      await ds.repo("attachments").remove(a.id, a.version);
    await ds.repo("parts").remove(p.id, p.version);
  });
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
