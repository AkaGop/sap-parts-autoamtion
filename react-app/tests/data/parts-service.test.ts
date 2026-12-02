import { beforeEach, describe, expect, it } from "vitest";
import { toForm } from "../../src/domain/part-form";
import { ConflictError, ValidationError } from "../../src/repositories/errors";
import { MemoryDriver } from "../../src/repositories/local/driver";
import type { DataService } from "../../src/services/data-service";
import { createPart, learnPair, savePartForm } from "../../src/services/parts-service";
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

describe("save the part form (M3.2)", () => {
  it("writes only the changed fields with the cleaned SAP values, in one audit entry", async () => {
    const p = await createPart(ds, { desc_en: "Sensor", sap_system: "P50" });
    const form = {
      ...toForm(p as never),
      desc_de: "  Sensor   induktiv ",
      price: "1.234,50",
      base_uom: "pc",
      class_name: "buzzer",
      use_for: "ecp, dsm",
    };
    const saved = await savePartForm(ds, p, form, { class_name: "ECL_B_27371214", use_for: "DSM, ECP" });
    expect(saved).toMatchObject({
      desc_de: "Sensor induktiv",
      price: 1234.5,
      base_uom: "PC",
      class_name: "ECL_B_27371214",
      use_for: "DSM, ECP",
      version: p.version + 1,
    });
    expect(await ds.repo("audit").count({ entity: "parts", action: "update" })).toBe(1);
    expect(await savePartForm(ds, saved, toForm(saved as never))).toBe(saved); // nothing changed
    expect(await ds.repo("audit").count({ entity: "parts", action: "update" })).toBe(1);
  });

  it("refuses text in a number field, an old version and a locked status", async () => {
    const p = await createPart(ds, { desc_en: "Sensor", sap_system: "P50" });
    await expect(savePartForm(ds, p, { ...toForm(p as never), price: "abc" })).rejects.toThrow(
      ValidationError,
    );
    const p2 = await savePartForm(ds, p, { ...toForm(p as never), mrp_controller: "M01" });
    await expect(savePartForm(ds, p, { ...toForm(p as never), mrp_controller: "M02" })).rejects.toThrow(
      ConflictError,
    );
    const done = await ds.repo("parts").update(p2.id, { status: "created" } as never, p2.version);
    await expect(savePartForm(ds, done, { ...toForm(done as never), mrp_controller: "M03" })).rejects.toThrow(
      /cannot be edited/,
    );
  });
});

describe("learned glossary pairs (M3.3)", () => {
  it("adds a learned pair once, updates it when the German text changes", async () => {
    await learnPair(ds, "  Magazine   guide roller ", "Magazin Führungsrolle", "6021767");
    await learnPair(ds, "MAGAZINE GUIDE ROLLER", "Magazin Führungsrolle", "6021767"); // same: no change
    let rows = await ds.repo("glossary").all();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ en: "Magazine guide roller", source: "learned", sap_matnr: "6021767" });
    await learnPair(ds, "magazine guide roller", "Magazin-Führungsrolle");
    rows = await ds.repo("glossary").all();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ de: "Magazin-Führungsrolle", sap_matnr: "6021767" });
    await learnPair(ds, "", "x");
    expect(await ds.repo("glossary").count()).toBe(1);
    expect(await ds.repo("audit").count({ entity: "glossary" })).toBe(2);
  });

  it("the form saves the suggestion state of the descriptions", async () => {
    const p = await createPart(ds, { desc_en: "Pneumatic cylinder", sap_system: "P50" });
    const s = await savePartForm(ds, p, {
      ...toForm(p as never),
      desc_de: "Pneumatikzylinder",
      de_state: "suggested",
    });
    expect(s).toMatchObject({ desc_de: "Pneumatikzylinder", de_state: "suggested" });
    const c = await savePartForm(ds, s, { ...toForm(s as never), de_state: "confirmed" });
    expect(c.de_state).toBe("confirmed");
  });
});
