import { describe, expect, it } from "vitest";
import { diff } from "../../src/services/data-service";

describe("audit diff", () => {
  it("lists changed plain fields and skips system fields", () => {
    expect(diff({ a: 1, b: "x", version: 1 }, { a: 2, b: "x", version: 2 })).toEqual({ a: [1, 2] });
  });
  it("walks into JSON objects down to the changed leaf", () => {
    const before = { values: { storage_type: { value: "E23", note: "n" }, plant: { value: "0230" } } };
    const after = { values: { storage_type: { value: "E20", note: "n" }, plant: { value: "0230" } } };
    expect(diff(before, after)).toEqual({ "values.storage_type.value": ["E23", "E20"] });
  });
  it("added and removed keys inside objects", () => {
    expect(diff({ v: { a: 1 } }, { v: { b: 2 } })).toEqual({ "v.a": [1, null], "v.b": [null, 2] });
  });
  it("arrays are compared as a whole", () => {
    expect(diff({ roles: ["A"] }, { roles: ["A", "B"] })).toEqual({ roles: [["A"], ["A", "B"]] });
  });
  it("new records list their fields as they are", () => {
    expect(diff(null, { values: { a: 1 } })).toEqual({ values: [null, { a: 1 }] });
  });
});
