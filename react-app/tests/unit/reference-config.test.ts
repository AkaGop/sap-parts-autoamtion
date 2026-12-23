import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { REF_TABLES, refTable, type RefEntity } from "../../src/domain/reference-config";
import { SCHEMA } from "../../src/domain/schema";
import type { SeedFile } from "../../src/seed/seed-format";

const seed = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "../../public/seed/seed.json"), "utf8"),
) as SeedFile;
const check = (e: RefEntity, row: Record<string, unknown>, all: Record<string, unknown>[] = [row]) =>
  refTable(e)!.check?.(row, all) ?? [];
const lines = [
  { code: "DSM", kind: "line" },
  { code: "ECP", kind: "line" },
];

describe("reference table config", () => {
  it("only names fields that exist in the schema", () => {
    for (const r of REF_TABLES) {
      const fields = Object.keys(SCHEMA[r.entity].fields);
      for (const f of [
        ...r.columns,
        ...r.search,
        r.sort.field,
        ...(r.upper ?? []),
        ...Object.keys(r.options ?? {}),
      ])
        expect(fields, `${r.entity}.${f}`).toContain(f);
    }
  });

  it("every seed row (from the real Excel files) passes the list rules", () => {
    for (const r of REF_TABLES) {
      const rows = (seed.entities[r.entity] ?? []) as Record<string, unknown>[];
      // the machine manufacturers never were an Excel file
      if (r.entity !== "machineNames") expect(rows.length, r.entity).toBeGreaterThan(0);
      const bad = rows
        .map((row) => ({ row, issues: check(r.entity, row, rows) }))
        .filter((x) => x.issues.length);
      expect(bad, r.entity).toEqual([]);
    }
  });

  it.each([
    ["ECL_B_27022290", 0],
    ["ECL_B_2702229", 1],
    ["ecl_b_27022290", 1],
    ["", 1],
  ])("class %s -> %i problem(s)", (class_name, n) => {
    expect(check("classes", { class_name })).toHaveLength(n);
  });

  it("tool lines: codes upper case, no separators; groups need 2+ known lines and 4 letters", () => {
    expect(check("toolLines", { code: "DSM", kind: "line" })).toEqual([]);
    expect(check("toolLines", { code: "dsm", kind: "line" })[0]?.field).toBe("code");
    expect(check("toolLines", { code: "A,B", kind: "line" })[0]?.message).toMatch(/cannot contain/);
    expect(check("toolLines", { code: "DSM", kind: "line", members: ["X"] })[0]?.field).toBe("members");
    const g = (code: string, members: string[]) =>
      check("toolLines", { code, kind: "group", members }, lines);
    expect(g("Loaders", ["DSM", "ECP"])).toEqual([]);
    expect(g("Loaders", ["DSM"])[0]?.message).toMatch(/at least 2/);
    expect(g("Loaders", ["DSM", "XYZ"])[0]?.message).toMatch(/Unknown lines: XYZ/);
    expect(g("AB", ["DSM", "ECP"])[0]?.message).toMatch(/4 letters/);
    expect(check("toolLines", { code: "NA", kind: "na" })[0]?.message).toMatch(/N\/A/);
  });

  it("material groups, exchange rates, CharMap, suppliers, aliases", () => {
    expect(check("materialGroups", { code: "3601" })).toEqual([]);
    expect(check("materialGroups", { code: "36A1" })).toHaveLength(1);
    expect(check("exchangeRates", { currency: "USD", rate_to_eur: 0.9 })).toEqual([]);
    expect(check("exchangeRates", { currency: "EUR", rate_to_eur: 1 })[0]?.message).toMatch(/base/);
    expect(check("exchangeRates", { currency: "US", rate_to_eur: 0 })).toHaveLength(2);
    expect(check("charMap", { characteristic: "X", part_field: "Not a column" })).toHaveLength(1);
    expect(check("suppliers", { supplier_no: "467470", country: "AT" })).toEqual([]);
    expect(check("suppliers", { supplier_no: "46-74", country: "Austria" })).toHaveLength(2);
    expect(check("supplierAliases", { quote_name: "X", supplier_no: "", country: "" })).toEqual([]);
    expect(check("supplierAliases", { quote_name: "X", supplier_no: "abc" })).toHaveLength(1);
  });
});
