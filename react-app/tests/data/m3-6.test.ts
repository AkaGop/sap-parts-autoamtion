/** M3.6: duplicate warning against the master list and the other parts (decision 58). */
import { beforeEach, describe, expect, it } from "vitest";
import type { RecordOf } from "../../src/domain/types";
import { MemoryDriver } from "../../src/repositories/local/driver";
import type { DataService } from "../../src/services/data-service";
import {
  listDuplicateFlags,
  loadDuplicateSource,
  partDuplicates,
} from "../../src/services/duplicate-service";
import { createPart } from "../../src/services/parts-service";
import { createLocalDataService } from "../../src/services/service-factory";
import { loadSettings, saveSetting } from "../../src/services/settings-service";

let ds: DataService;
beforeEach(async () => {
  ds = createLocalDataService(new MemoryDriver(), {
    now: () => new Date("2026-12-02T10:00:00Z"),
    user: () => "kelly@x.invalid",
  });
  await ds.repo("sapProfiles").create({ name: "HTB3 / 0230", plant: "0230", values: {} } as never);
});
const part = async (desc_en: string, mfr_part_no: string, status = "to_fill") => {
  const p = await createPart(ds, { desc_en, sap_system: "P50" });
  return ds.repo("parts").update(p.id, { mfr_part_no, status } as never, p.version);
};
const input = (p: RecordOf<"parts">) => ({
  mfr_part_no: p.mfr_part_no,
  manufacturer_no: p.manufacturer_no,
  desc_en: p.desc_en,
});

describe("duplicate service", () => {
  it("finds the master list and other parts, never the part itself or a cancelled part", async () => {
    await ds.repo("masterList").create({
      sap_matnr: "40001234",
      mfr_part_no: "6205-2RSH",
      supplier_description: "Deep groove ball bearing 6205-2RS",
    } as never);
    const a = await part("Deep groove ball bearing 6205-2RS", "6205 2RSH");
    const b = await part("Deep groove ball bearing 6205-2RS C3", "6205-2RSH/C3");
    await part("Deep groove ball bearing 6205-2RS", "6205-2RSH", "cancelled");
    const src = await loadDuplicateSource(ds);
    const r = partDuplicates(src, a.id, input(a));
    expect(r.hits.map((h) => h.matnr)).toEqual(["40001234", b.id]);
    expect(r.warn[0]).toBe("40001234 (same Mfr Part Number)");
    expect(r.stop).toEqual([]);
    expect(src.partNames.has(b.id)).toBe(true);
    const flags = listDuplicateFlags(src, await ds.repo("parts").all());
    expect(flags.get(a.id)).toEqual(["40001234"]);
    expect(flags.has(b.id)).toBe(false); // only similar: shown in the form, not flagged in the list
  });

  it("a part already in the master list is matched once (by its SAP number), not twice", async () => {
    const a = await part("Gear motor 0.37 kW", "2KJ3101-1EF22", "created");
    await ds.repo("masterList").create({
      sap_matnr: "40009999",
      mfr_part_no: "2KJ3101-1EF22",
      supplier_description: "Gear motor 0.37 kW",
      part_id: a.id,
    } as never);
    const b = await part("Gear motor 0.37 kW", "2KJ3101-1EF22");
    const src = await loadDuplicateSource(ds);
    expect(partDuplicates(src, b.id, input(b)).hits.map((h) => h.matnr)).toEqual(["40009999"]);
    expect(partDuplicates(src, a.id, input(a)).hits.map((h) => h.matnr)).toEqual([b.id]);
  });

  it("settings: OFF switches a check off, similar words widens / narrows the description search", async () => {
    const a = await part("Timing belt HTD 5M-450", "TB-1");
    const b = await part("Timing belt HTD 8M-800", "TB-2");
    await part("Timing pulley", "TP-1");
    let src = await loadDuplicateSource(ds);
    expect(partDuplicates(src, a.id, input(a)).hits.map((h) => h.matnr)).toEqual([b.id]);
    await saveSetting(ds, "checks.similarWords", 1, await loadSettings(ds));
    src = await loadDuplicateSource(ds);
    expect(partDuplicates(src, a.id, input(a)).hits).toHaveLength(2);
    await saveSetting(ds, "checks.duplicateDescription", "OFF", await loadSettings(ds));
    src = await loadDuplicateSource(ds);
    expect(partDuplicates(src, a.id, input(a)).hits).toEqual([]);
  });
});
