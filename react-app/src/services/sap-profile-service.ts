/** Read and save the SAP profile (Defaults sheet). One profile for now (decision 33). */
import { normaliseProfileValue, validateProfile, type ProfileValues } from "../domain/sap-profile";
import type { RecordOf } from "../domain/types";
import { ValidationError } from "../repositories/errors";
import { requireRight, type DataService } from "./data-service";

export async function loadProfile(ds: DataService): Promise<RecordOf<"sapProfiles"> | null> {
  const all = await ds.repo("sapProfiles").all();
  return all.sort((a, b) => a.name.localeCompare(b.name))[0] ?? null;
}

export interface ProfileChange {
  value?: string;
  note?: string;
}

/**
 * Apply changes to the profile the user saw (`version`). Values are normalised (codes upper-case), the whole
 * profile is validated, and the plant column follows the `plant` value. Version mismatch -> ConflictError.
 */
export async function saveProfile(
  ds: DataService,
  profile: RecordOf<"sapProfiles">,
  changes: Record<string, ProfileChange>,
): Promise<RecordOf<"sapProfiles">> {
  requireRight(ds, "settings.edit", "sapProfiles");
  const values: ProfileValues = { ...(profile.values as ProfileValues) };
  for (const [key, c] of Object.entries(changes)) {
    const before = values[key] ?? { value: "" };
    values[key] = {
      ...before,
      ...(c.value !== undefined ? { value: normaliseProfileValue(key, c.value) } : {}),
      ...(c.note !== undefined ? { note: c.note.trim() } : {}),
    };
  }
  const issues = validateProfile(values);
  if (issues.length)
    throw new ValidationError(
      "sapProfiles",
      issues.map((i) => ({ field: i.key, message: i.message })),
    );
  const plant = values.plant?.value ?? profile.plant;
  return ds.repo("sapProfiles").update(profile.id, { values, plant }, profile.version);
}
