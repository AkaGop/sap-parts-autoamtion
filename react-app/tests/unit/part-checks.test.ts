/** Part checks: the rules not covered by the Python fixture, and the app additions (decision 54). */
import { describe, expect, it } from "vitest";
import {
  allowedMaterialGroups,
  checkPart,
  ClassIndex,
  materialGroupCode,
  NO_RULES,
  partCategory,
  toFloat,
  type PartRules,
} from "../../src/domain/part-checks";
import { changedFields, fromForm, toForm } from "../../src/domain/part-form";
import { SupplierIndex } from "../../src/domain/supplier-match";
import { buildToolLines } from "../../src/domain/use-for";

const GOOD = {
  desc_en: "Sensor",
  desc_de: "Sensor",
  base_uom: "PC",
  material_group: "3606",
  class_name: "ECL_B_12345678",
  mfr_part_no: "ABC-1",
  manufacturer_no: "100001",
  country_origin: "DE",
  reorder_point: "1",
  planned_deliv_time: "5",
  part_category: "New part",
  price: "10",
  use_for: "DSM",
};
const rules: PartRules = {
  ...NO_RULES,
  classes: new ClassIndex([
    { class_name: "ECL_B_12345678", keyword: "SENSOR" },
    { class_name: "ECL_B_87654321", keyword: "OLD THING" },
  ]),
  inactive: { classes: new Set(["ECL_B_87654321"]), lines: new Set(["OLD"]), groups: new Set(["3608"]) },
  toolLines: buildToolLines([
    { code: "DSM", meaning: "Desmear", kind: "line" },
    { code: "OLD", meaning: "Old line", kind: "line" },
  ]),
  suppliers: new SupplierIndex([
    { supplier_no: "100001", name: "ACME GMBH", country: "DE" },
    { supplier_no: "100002", name: "SLEEPY AG", country: "AT", active: false },
  ]),
  materialGroups: allowedMaterialGroups("3601-3608", [], true),
  useForRequired: true,
  useForMax: 30,
};
const codes = (row: Record<string, unknown>, r = rules) => checkPart(row, r).issues.map((i) => i.code);

describe("checkPart", () => {
  it("a complete part passes with notes for class and supplier", () => {
    const c = checkPart(GOOD, rules);
    expect(c.issues).toEqual([]);
    expect(c.notes.map((n) => n.text)).toEqual([
      "ECL_B_12345678 = SENSOR",
      "supplier 100001 = ACME GMBH (DE)",
    ]);
  });
  it("MOQ is required only with the setting; the Python rules do not ask for it", () => {
    const noMoq = { ...GOOD, moq: "" };
    expect(codes(noMoq)).not.toContain("moq_empty");
    expect(codes(noMoq, { ...rules, moqRequired: true })).toContain("moq_empty");
    expect(codes({ ...GOOD, moq: "1" }, { ...rules, moqRequired: true })).not.toContain("moq_empty");
  });

  it("deactivated class, line, group and supplier are warnings, not errors", () => {
    const c = checkPart(
      {
        ...GOOD,
        class_name: "ECL_B_87654321",
        use_for: "old",
        material_group: "3608",
        manufacturer_no: "100002",
      },
      rules,
    );
    expect(c.issues.map((i) => [i.code, i.level])).toEqual([
      ["class_inactive", "warning"],
      ["supplier_inactive", "warning"],
      ["use_for_inactive", "warning"],
      ["material_group_inactive", "warning"],
    ]);
    expect(c.issues.filter((i) => i.level === "error")).toEqual([]);
  });
  it("cleans the values SAP gets", () => {
    const c = checkPart(
      {
        ...GOOD,
        class_name: "sensor",
        use_for: "dsm",
        material_group: "3606 - Electro",
        country_origin: "de",
      },
      rules,
    );
    expect(c.clean).toEqual({
      class_name: "ECL_B_12345678",
      use_for: "DSM",
      material_group: "3606",
      country_origin: "DE",
    });
  });
  it("numbers: 0 is a value, not empty; booleans are never a Y/N error", () => {
    expect(codes({ ...GOOD, reorder_point: 0, price: 0, military: true, consignment: false })).toEqual([
      "price_zero",
    ]);
    expect(codes({ ...GOOD, price: Infinity })).toEqual([]);
  });
  it("without reference lists: class format only, no Use for or supplier rules", () => {
    expect(codes({ ...GOOD, class_name: "nonsense", use_for: "" }, NO_RULES)).toEqual(["class_format"]);
    expect(codes({ ...GOOD, manufacturer_no: "1" }, NO_RULES)).toEqual([]);
  });
  it("counts characters, not UTF-16 units", () => {
    expect(codes({ ...GOOD, desc_en: "😀".repeat(40) })).toEqual([]);
    expect(codes({ ...GOOD, desc_en: "😀".repeat(41) })).toEqual(["too_long"]);
  });
  it("unknown supplier is a warning when the check is not strict", () => {
    const c = checkPart({ ...GOOD, manufacturer_no: "999999" }, { ...rules, supplierStrict: false });
    expect(c.issues.map((i) => [i.code, i.level])).toEqual([["supplier_unknown", "warning"]]);
  });
});

describe("helpers", () => {
  it("toFloat reads German and English numbers like Python", () => {
    expect(toFloat("1.234,56")).toBe(1234.56);
    expect(toFloat("1,5")).toBe(1.5);
    expect(toFloat(" 1 000 ")).toBe(1000);
    expect(toFloat("1e2")).toBe(100);
    expect(toFloat("1_000")).toBe(1000);
    expect(toFloat("")).toBeNull();
    expect(() => toFloat("abc")).toThrow();
    expect(() => toFloat("1.2.3")).toThrow();
  });
  it("material group code, part category, allowed groups", () => {
    expect(materialGroupCode(3602)).toBe("3602");
    expect(materialGroupCode("3602.0")).toBe("3602");
    expect(partCategory("Verbrauchsmaterial")).toBe("consumable");
    expect(partCategory("x")).toBeNull();
    const rows = [{ code: "3602", meaning: "Machine", active: false }];
    expect([...allowedMaterialGroups("3601-3603", rows).keys()]).toEqual(["3601", "3603"]);
    expect([...allowedMaterialGroups("3601;3602", rows, true)]).toEqual([
      ["3601", "Drive element"],
      ["3602", "Machine"],
    ]);
    expect(allowedMaterialGroups("", []).size).toBe(8);
  });
  it("form values <-> record values", () => {
    const f = toForm({ price: 12.5, military: true, desc_en: null });
    expect(f).toMatchObject({ price: "12,5", military: true, desc_en: "" });
    const changed = { ...f, price: "13", desc_en: " a  b ", po_text_en: " line1\n line2 " };
    expect(changedFields(changed, f)).toEqual(["desc_en", "price", "po_text_en"]);
    expect(fromForm(changed, f)).toEqual({
      patch: { desc_en: "a b", price: 13, po_text_en: "line1\n line2" },
      bad: [],
    });
    expect(fromForm({ ...f, moq: "lots" }, f).bad).toEqual(["moq"]);
    expect(fromForm({ ...f, desc_de: "" }, { ...f, desc_de: "x" }).patch).toEqual({ desc_de: null });
  });
});
