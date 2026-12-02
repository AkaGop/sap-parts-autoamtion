/** Parts (Phase 3): create; more (save, workflow) follows in M3.2 / M3.4. */
import { SAP_SYSTEMS } from "../domain/schema";
import type { RecordOf } from "../domain/types";
import { ValidationError } from "../repositories/errors";
import type { DataService } from "./data-service";

export interface NewPartInput {
  desc_en: string;
  sap_system: string;
}

/** A new part starts in "To fill", in the plant of the SAP profile. */
export async function createPart(ds: DataService, input: NewPartInput): Promise<RecordOf<"parts">> {
  const desc = input.desc_en.trim().replace(/\s+/g, " ");
  const issues: { field: string; message: string }[] = [];
  if (!desc) issues.push({ field: "desc_en", message: "Enter a short English description" });
  if (desc.length > 40)
    issues.push({ field: "desc_en", message: `At most 40 characters (now ${desc.length})` });
  if (!SAP_SYSTEMS.includes(input.sap_system as never))
    issues.push({ field: "sap_system", message: `SAP system: ${SAP_SYSTEMS.join(" or ")}` });
  if (issues.length) throw new ValidationError("parts", issues);
  const [profile] = (await ds.repo("sapProfiles").all()).sort((a, b) => a.name.localeCompare(b.name));
  return ds.repo("parts").create({
    status: "to_fill",
    plant: profile?.plant ?? "0230",
    sap_profile_id: profile?.id ?? null,
    sap_system: input.sap_system,
    desc_en: desc,
    de_state: "empty",
    part_category: "New part",
    military: false,
    consignment: false,
    create_anyway: false,
  } as never);
}
