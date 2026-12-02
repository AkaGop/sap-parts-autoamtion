import { beforeEach, describe, expect, it } from "vitest";
import { ValidationError } from "../../src/repositories/errors";
import { MemoryDriver } from "../../src/repositories/local/driver";
import type { DataService } from "../../src/services/data-service";
import { createPart } from "../../src/services/parts-service";
import { createLocalDataService } from "../../src/services/service-factory";

let ds: DataService;
beforeEach(async () => {
  ds = createLocalDataService(new MemoryDriver(), {
    now: () => new Date("2026-12-02T10:00:00Z"),
    user: () => "r@x.invalid",
  });
  await ds.repo("sapProfiles").create({ name: "HTB3 / 0230", plant: "0230", values: {} } as never);
});

describe("create part", () => {
  it("starts in To fill with a readable id, the profile's plant and an audit entry", async () => {
    const p = await createPart(ds, { desc_en: "  M12   Inductive Sensor ", sap_system: "P50" });
    expect(p).toMatchObject({
      id: "SP-2026-00001",
      status: "to_fill",
      plant: "0230",
      sap_system: "P50",
      desc_en: "M12 Inductive Sensor",
      de_state: "empty",
      created_by: "r@x.invalid",
    });
    expect((await createPart(ds, { desc_en: "Second", sap_system: "C48" })).id).toBe("SP-2026-00002");
    expect(await ds.repo("audit").count({ entity: "parts", action: "create" })).toBe(2);
  });

  it("refuses an empty or too long description and an unknown SAP system (nothing saved)", async () => {
    await expect(createPart(ds, { desc_en: "  ", sap_system: "P50" })).rejects.toThrow(ValidationError);
    await expect(createPart(ds, { desc_en: "x".repeat(41), sap_system: "P50" })).rejects.toThrow(
      /40 characters \(now 41\)/,
    );
    await expect(createPart(ds, { desc_en: "ok", sap_system: "X1" })).rejects.toThrow(/C48 or P50/);
    expect(await ds.repo("parts").count()).toBe(0);
  });
});
