import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildBlueprint } from "../../src/domain/blueprint";
import { ENTITY_NAMES, SCHEMA, type FieldDef } from "../../src/domain/schema";
import { checkField, validateRecord } from "../../src/domain/validate-record";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { createLocalDataService } from "../../src/services/service-factory";

describe("schema", () => {
  it("has unique SharePoint list names starting with SAP_", () => {
    const lists = ENTITY_NAMES.map((e) => SCHEMA[e].list);
    expect(new Set(lists).size).toBe(lists.length);
    for (const l of lists) expect(l).toMatch(/^SAP_[A-Za-z]+$/);
  });

  it("every entity's title field exists and no field reuses a system name", () => {
    for (const e of ENTITY_NAMES) {
      const fields = SCHEMA[e].fields as Record<string, FieldDef>;
      expect(Object.keys(fields), e).toContain(SCHEMA[e].title);
      for (const sys of ["id", "created_at", "created_by", "modified_at", "modified_by", "version"])
        expect(fields[sys], `${e}.${sys}`).toBeUndefined();
    }
  });

  it("column names are SharePoint-safe and choices are non-empty", () => {
    for (const e of ENTITY_NAMES)
      for (const [name, d] of Object.entries(SCHEMA[e].fields as Record<string, FieldDef>)) {
        expect(name, `${e}.${name}`).toMatch(/^[a-z][a-z0-9_]{0,31}$/);
        if (d.type === "choice") expect(d.choices?.length, `${e}.${name}`).toBeGreaterThan(0);
      }
  });

  it("parts follow the master list columns of today's Excel", () => {
    expect(Object.keys(SCHEMA.masterList.fields)).toHaveLength(26); // 24 Excel columns + part_id + sap_system
  });

  it("the SharePoint blueprint file is up to date (run npm run blueprint)", () => {
    const file = readFileSync(
      resolve(import.meta.dirname, "../../../sharepoint/SAP_LIST_BLUEPRINT.md"),
      "utf8",
    );
    expect(file).toBe(buildBlueprint());
  });
});

describe("field checks", () => {
  const def = (d: Partial<FieldDef>): FieldDef => ({ type: "text", label: "F", ...d });
  it.each([
    [def({ required: true }), null, "F is required"],
    [def({ required: true }), "", "F is required"],
    [def({}), null, null],
    [def({ max: 3 }), "abcd", "F: max 3 characters (has 4)"],
    [def({}), "x".repeat(256), "F: max 255 characters"],
    [def({ type: "note" }), "x".repeat(1000), null],
    [def({ type: "number" }), Number.NaN, "F must be a number"],
    [def({ type: "number" }), 0, null],
    [def({ type: "bool" }), "yes", "F must be yes or no"],
    [def({ type: "date" }), "02.12.2026", "F must be a date (YYYY-MM-DD)"],
    [def({ type: "date" }), "2026-12-02", null],
    [def({ type: "datetime" }), "2026-12-02T10:00:00.000Z", null],
    [def({ type: "datetime" }), "2026-12-02", "F must be a date and time"],
    [def({ type: "choice", choices: ["a", "b"] }), "c", "F must be one of: a, b"],
    [def({ type: "list" }), ["a", 1], "F must be a list of texts"],
    [def({ type: "list" }), ["a"], null],
    [def({ type: "json" }), { any: 1 }, null],
  ])("%o with %o -> %s", (d, value, expected) => {
    expect(checkField("f", d, value)).toBe(expected);
  });

  it("validateRecord reports unknown fields", () => {
    expect(validateRecord("charMap", { characteristic: "a", part_field: "b", extra: 1 })).toEqual([
      { field: "extra", message: "Unknown field extra" },
    ]);
  });
});

describe("fields taken out of the model", () => {
  it("a stored record that still has one can be read and saved again", async () => {
    const driver = new MemoryDriver();
    const ds = createLocalDataService(driver, { now: () => new Date(), user: () => "a@x.invalid" });
    const role = await ds.repo("roles").create({ name: "Old role", permissions: [] });
    await driver.put("roles", { ...role, field_groups: [] });
    expect(await ds.repo("roles").get(role.id)).not.toHaveProperty("field_groups");
    expect((await ds.repo("roles").all())[0]).not.toHaveProperty("field_groups");
    const saved = await ds.repo("roles").update(role.id, { name: "Renamed" }, role.version);
    expect(saved.name).toBe("Renamed");
    expect(await driver.get("roles", role.id)).not.toHaveProperty("field_groups");
  });
});
