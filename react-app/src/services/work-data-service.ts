/**
 * Delete all parts and quotes (M9.8, decision 94; local mode): the app starts empty again. Reference data, SAP
 * profile, settings, roles, users and the audit log stay. There is no backup and no way back.
 */
import type { Permission } from "../domain/permissions";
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
