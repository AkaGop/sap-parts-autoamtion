/** The record of missing parts (decision 130): one row of SAP_MissingParts per case. */
import { hoursOf, openFields, type MissingDraft, type SavedMissing } from "../domain/missing-part";
import { ValidationError } from "../repositories/errors";
import { requireRight, type DataService } from "./data-service";

/** Newest first. Empty while the list does not exist. */
export const missingParts = async (ds: DataService): Promise<SavedMissing[]> =>
  ((await ds.repo("missingParts").all()) as SavedMissing[]).sort(
    (a, b) => b.day.localeCompare(a.day) || b.id.localeCompare(a.id),
  );

/** `seen` = the row the person looked at, null = a new case. */
export async function saveMissing(
  ds: DataService,
  draft: MissingDraft,
  seen: { id: string; version: number } | null,
  today: string,
): Promise<void> {
  requireRight(ds, "parts.create", "missingParts");
  const open = openFields(draft, today);
  if (open.length || !draft.reason)
    throw new ValidationError(
      "missingParts",
      open.map((field) => ({ field, message: "Fill this in" })),
    );
  const fields = {
    day: draft.day,
    name: draft.name.trim(),
    part: draft.part,
    machine: draft.machine.trim(),
    hours: hoursOf(draft.hours)!,
    reason: draft.reason,
    solved: draft.solved?.trim() || null,
  };
  if (seen) await ds.repo("missingParts").update(seen.id, fields, seen.version);
  else await ds.repo("missingParts").create(fields);
}

export async function removeMissing(ds: DataService, seen: { id: string; version: number }): Promise<void> {
  requireRight(ds, "parts.create", "missingParts");
  await ds.repo("missingParts").remove(seen.id, seen.version);
}
