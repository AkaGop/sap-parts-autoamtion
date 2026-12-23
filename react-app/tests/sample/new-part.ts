/** One new part in "To fill", for tests that need just a part (in the app parts come from a quote). */
import type { SapSystem } from "../../src/domain/schema";
import type { RecordOf } from "../../src/domain/types";
import type { DataService } from "../../src/services/data-service";
import { loadProfile } from "../../src/services/sap-profile-service";

export async function newPart(
  ds: DataService,
  input: { desc_en: string; sap_system: SapSystem },
): Promise<RecordOf<"parts">> {
  const profile = await loadProfile(ds);
  return ds.repo("parts").create({
    ...input,
    status: "to_fill",
    plant: profile?.plant ?? "0230",
    sap_profile_id: profile?.id ?? null,
    de_state: "empty",
    part_category: "New part",
    military: false,
    consignment: false,
    create_anyway: false,
  });
}
