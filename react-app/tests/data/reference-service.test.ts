import { beforeEach, describe, expect, it } from "vitest";
import { ConflictError, ValidationError } from "../../src/repositories/errors";
import { MemoryDriver } from "../../src/repositories/local/driver";
import type { DataService } from "../../src/services/data-service";
import { deleteRef, normaliseRef, saveRef } from "../../src/services/reference-service";
import { createLocalDataService } from "../../src/services/service-factory";

let ds: DataService;
beforeEach(async () => {
  ds = createLocalDataService(new MemoryDriver(), { now: () => new Date(), user: () => "a@x.invalid" });
  await ds.repo("toolLines").bulkCreate([
    { code: "DSM", meaning: "Desmear", kind: "line", members: null, active: true },
    { code: "ECP", meaning: "Copper", kind: "line", members: null, active: true },
    { code: "Loaders", meaning: null, kind: "group", members: ["DSM", "ECP"], active: true },
  ]);
});

describe("reference service", () => {
  it("normalises: trims, single spaces, upper-cases configured fields, empty -> null, lists de-duplicated", () => {
    expect(
      normaliseRef("classes", { class_name: " ecl_b_12345678 ", keyword: "  Pump   seal ", language: "" }),
    ).toEqual({ class_name: "ECL_B_12345678", keyword: "Pump seal", language: null });
    expect(normaliseRef("toolLines", { members: [" dsm", "DSM", "", "ecp "] })).toEqual({
      members: ["DSM", "ECP"],
    });
    expect(normaliseRef("toolLines", { members: [] })).toEqual({ members: null });
    expect(normaliseRef("classes", { unknown: 1 })).toEqual({});
  });

  it.each([
    [
      "classes",
      { class_name: "ecl_b_12345678", keyword: "Pump", active: true },
      "class_name",
      "ECL_B_12345678",
    ],
    ["materialGroups", { code: "3609", meaning: "Test", active: true }, "code", "3609"],
    ["exchangeRates", { currency: "chf", rate_to_eur: 1.05 }, "currency", "CHF"],
    ["charMap", { characteristic: "Weight", part_field: "Mfr Part Number" }, "characteristic", "Weight"],
    ["glossary", { en: "Pump", de: "Pumpe", source: "seed" }, "en", "Pump"],
  ] as const)("creates, updates and deletes %s (audited)", async (entity, data, key, value) => {
    const created = (await saveRef(ds, entity, data)) as unknown as Record<string, unknown> & {
      id: string;
      version: number;
    };
    expect(created[key]).toBe(value);
    const patch =
      entity === "exchangeRates"
        ? { rate_to_eur: 1.1 }
        : entity === "charMap"
          ? { characteristic: "Mass" }
          : entity === "glossary"
            ? { de: "Pumpe neu" }
            : { active: false };
    const updated = await saveRef(ds, entity, patch, created as never);
    expect(updated.version).toBe(2);
    await deleteRef(ds, entity, updated as never);
    expect(await ds.repo(entity).count()).toBe(0);
    const actions = (await ds.repo("audit").all({ entity })).map((a) => a.action).sort();
    expect(actions).toEqual(["create", "delete", "update"]);
  });

  it("refuses rows that break the list rules or the schema (nothing saved)", async () => {
    await expect(saveRef(ds, "classes", { class_name: "X1", keyword: "Pump", active: true })).rejects.toThrow(
      ValidationError,
    );
    await expect(saveRef(ds, "materialGroups", { code: "3601", active: true })).rejects.toThrow(/Meaning/);
    await expect(saveRef(ds, "exchangeRates", { currency: "USD", rate_to_eur: "abc" })).rejects.toThrow(
      ValidationError,
    );
    expect(await ds.repo("classes").count()).toBe(0);
  });

  it("checks a group against the other rows and refuses duplicates", async () => {
    await expect(
      saveRef(ds, "toolLines", {
        code: "Strange group",
        kind: "group",
        members: ["DSM", "XXX"],
        active: true,
      }),
    ).rejects.toThrow(/Unknown lines: XXX/);
    await expect(saveRef(ds, "toolLines", { code: "dsm", kind: "line", active: true })).rejects.toThrow();
    await expect(saveRef(ds, "toolLines", { code: "DSM", kind: "line", active: true })).rejects.toThrow(
      /already exists/,
    );
  });

  it("an edit on an old version is a conflict", async () => {
    const dsm = (await ds.repo("toolLines").all({ code: "DSM" }))[0]!;
    await saveRef(ds, "toolLines", { meaning: "New" }, dsm);
    await expect(saveRef(ds, "toolLines", { meaning: "Other" }, dsm)).rejects.toThrow(ConflictError);
  });

  it("a tool line used by a group cannot be deleted", async () => {
    const dsm = (await ds.repo("toolLines").all({ code: "DSM" }))[0]!;
    await expect(deleteRef(ds, "toolLines", dsm)).rejects.toThrow(/used by the group\(s\) Loaders/);
    const group = (await ds.repo("toolLines").all({ code: "Loaders" }))[0]!;
    await deleteRef(ds, "toolLines", group);
    await deleteRef(ds, "toolLines", dsm);
    expect(await ds.repo("toolLines").count()).toBe(1);
  });
});
