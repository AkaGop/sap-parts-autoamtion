import { describe, expect, it } from "vitest";
import {
  alnum,
  checkDuplicates,
  chunks,
  descPattern,
  duplicateFlags,
  f4Match,
  norm,
  partPatterns,
  type DupMode,
  type Material,
} from "../../src/domain/duplicates";
import fixture from "../fixtures/python/duplicates.json";

const materials: Material[] = fixture.materials.map(([matnr, partNo, supplier, desc]) => ({
  matnr: matnr!,
  partNo: partNo!,
  supplier: supplier!,
  desc: desc!,
}));

describe("Python DuplicateChecker parity", () => {
  it("helpers", () => {
    for (const [s, v] of Object.entries(fixture.helpers.alnum)) expect(alnum(s)).toBe(v);
    for (const [s, v] of Object.entries(fixture.helpers.chunks)) expect(chunks(s)).toEqual(v);
    for (const [s, v] of Object.entries(fixture.helpers.part_patterns)) expect(partPatterns(s)).toEqual(v);
    for (const [s, v] of Object.entries(fixture.helpers.desc_pattern)) expect(descPattern(s)).toBe(v);
  });

  it.each(fixture.cases.map((c, i) => [i, c] as const))("case %i", (_i, c) => {
    const r = checkDuplicates(c.part, materials, {
      partNo: c.modes.duplicate_check_part_no as DupMode,
      description: c.modes.duplicate_check_description as DupMode,
      similarDescription: c.modes.duplicate_check_similar_description as DupMode,
    });
    expect({ stop: r.stop, warn: r.warn }).toEqual({ stop: c.stop, warn: c.warn });
  });

  it("covers every rule", () => {
    const all = fixture.cases.flatMap((c) => [...c.stop, ...c.warn]).join("\n");
    for (const s of [
      "same supplier",
      "written differently",
      "similar Mfr Part Number",
      "in its description",
      "similar part number in description",
      "(same description)",
      "similar: ",
      "more with a similar description",
    ])
      expect(all).toContain(s);
  });
});

describe("duplicate helpers", () => {
  it("F4 match: whole field, '*' = anything, no case, special characters literal", () => {
    expect(f4Match("6205*2RSH", "6205-2rsh")).toBe(true);
    expect(f4Match("6205", "6205-2RSH")).toBe(false);
    expect(f4Match("*(PTFE)*", "Seal (ptfe) 20")).toBe(true);
    expect(f4Match("a.b", "axb")).toBe(false);
    expect(f4Match("*", "")).toBe(false);
  });
  it("norm and description words setting", () => {
    expect(norm("  M12  Sensor: ")).toBe("m12 sensor");
    expect(descPattern("Timing belt HTD", 3)).toBe("*Timing*belt*HTD*");
    expect(descPattern("Timing belt", 3)).toBeNull();
    expect(descPattern("Timing", 1)).toBe("*Timing*");
  });
  it("the part itself is not a duplicate; list flags use part number and description", () => {
    const items = [
      { id: "P1", matnr: "P1", partNo: "6205 2RSH", supplier: "", desc: "x" },
      { id: "P2", matnr: "P2", partNo: "", supplier: "", desc: "m12  inductive SENSOR" },
      { id: "P3", matnr: "P3", partNo: "ZZZ", supplier: "", desc: "nothing" },
    ];
    const flags = duplicateFlags(items, [...materials, ...items], { partNo: "WARN", description: "WARN" });
    expect(flags.get("P1")).toEqual(["40001234"]);
    expect(flags.get("P2")).toEqual(["40001242"]);
    expect(flags.has("P3")).toBe(false);
    expect(duplicateFlags(items, materials, { partNo: "OFF", description: "OFF" }).size).toBe(0);
  });
});
