import { beforeEach, describe, expect, it } from "vitest";
import { ConflictError, ValidationError } from "../../src/repositories/errors";
import { MemoryDriver } from "../../src/repositories/local/driver";
import type { DataService } from "../../src/services/data-service";
import { loadProfile, saveProfile } from "../../src/services/sap-profile-service";
import { createLocalDataService } from "../../src/services/service-factory";
import seed from "../../public/seed/seed.json";
import type { ProfileValues } from "../../src/domain/sap-profile";

const values = (seed as { entities: { sapProfiles: { values: ProfileValues }[] } }).entities.sapProfiles[0]!
  .values;
let ds: DataService;
beforeEach(async () => {
  ds = createLocalDataService(new MemoryDriver(), { now: () => new Date(), user: () => "a@x.invalid" });
  await ds.repo("sapProfiles").create({ name: "HTB3 / 0230", plant: "0230", values });
});

describe("SAP profile service", () => {
  it("saves values (normalised) and notes, keeps the rest, audits the change", async () => {
    const p = (await loadProfile(ds))!;
    const saved = await saveProfile(ds, p, {
      storage_type: { value: "e20", note: "Org. levels - E20 confirmed" },
    });
    const v = saved.values as ProfileValues;
    expect(v.storage_type).toEqual({ value: "E20", note: "Org. levels - E20 confirmed" });
    expect(v.plant).toEqual(values.plant);
    const [entry] = await ds.repo("audit").all({ entity: "sapProfiles", action: "update" });
    expect(entry!.changes).toEqual({
      "values.storage_type.value": ["E23", "E20"],
      "values.storage_type.note": [values.storage_type!.note, "Org. levels - E20 confirmed"],
    });
  });

  it("changing the plant value updates the plant column", async () => {
    const saved = await saveProfile(ds, (await loadProfile(ds))!, { plant: { value: "0231" } });
    expect(saved.plant).toBe("0231");
  });

  it("refuses an empty required value and invalid codes; nothing saved", async () => {
    const p = (await loadProfile(ds))!;
    await expect(saveProfile(ds, p, { mrp_controller: { value: "" } })).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(saveProfile(ds, p, { val_class_new: { value: "30" } })).rejects.toThrow(/4 digits/);
    expect((await loadProfile(ds))!.version).toBe(1);
  });

  it("a profile changed meanwhile gives a ConflictError", async () => {
    const stale = (await loadProfile(ds))!;
    await saveProfile(ds, stale, { lot_size: { value: "EX" } });
    await expect(saveProfile(ds, stale, { lot_size: { value: "WB" } })).rejects.toBeInstanceOf(ConflictError);
  });
});
