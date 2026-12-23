import type { FieldDef } from "../../src/domain/schema";
import {
  cellText,
  compareCells,
  formToValue,
  matches,
  valueToForm,
} from "../../src/pages/reference/ref-format";

const f = (type: FieldDef["type"]): FieldDef => ({ type, label: "x" });

describe("reference form helpers", () => {
  it("form text -> stored value", () => {
    expect(formToValue(f("number"), "1,05")).toBe(1.05);
    expect(formToValue(f("number"), " 2 000.5 ")).toBe(2000.5);
    expect(formToValue(f("number"), "")).toBeNull();
    expect(formToValue(f("number"), "abc")).toBe("abc");
    expect(formToValue(f("list"), "DSM; ecp ,\nFET")).toEqual(["DSM", "ecp", "FET"]);
    expect(formToValue(f("list"), " ")).toBeNull();
    expect(formToValue(f("text"), "  ")).toBeNull();
    expect(formToValue(f("bool"), true)).toBe(true);
  });
  it("stored value -> form text and cell text", () => {
    expect(valueToForm(f("bool"), undefined)).toBe(true);
    expect(valueToForm(f("list"), ["A", "B"])).toBe("A, B");
    expect(valueToForm(f("text"), null)).toBe("");
    expect(cellText(f("number"), 1234.5)).toBe("1,234.5");
    expect(cellText(undefined, null)).toBe("");
  });
  it("search and sort (numbers numeric, empty last)", () => {
    const row = { id: "1", version: 1, code: "DSM", meaning: "Desmear line" };
    expect(matches(row, ["code", "meaning"], " desmear ")).toBe(true);
    expect(matches(row, ["code"], "desmear")).toBe(false);
    expect(["B10", null, "B2", "a"].sort(compareCells)).toEqual(["a", "B2", "B10", null]);
    expect([3, 1, 2].sort(compareCells)).toEqual([1, 2, 3]);
  });
});
