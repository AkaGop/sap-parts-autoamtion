/** TypeScript "Use for" = Python expand_lines on the real Tool_lines.xlsx (fixture: what the
 *  Python tool answered, frozen). Only difference: decision 44 (group names with a comma). */
import { describe, expect, it } from "vitest";
import { buildToolLines, expandLines, norm, useForProblems } from "../../src/domain/use-for";
import fixture from "../fixtures/python/use_for.json";
import seed from "../../public/seed/seed.json";

type Row = { code: string; meaning: string; kind: string; members: string[] | null; active: boolean };
const rows = (seed as unknown as { entities: { toolLines: Row[] } }).entities.toolLines;
const allowed = buildToolLines(rows);
const COMMA_GROUP = /buffer \(dfx,\s*uby\)/i;

describe("Use for - parity with the Python tool", () => {
  it("builds the same lines and groups from the seed as Python from the Excel file", () => {
    expect(Object.fromEntries(allowed.lines)).toEqual(fixture.lines);
    expect(Object.fromEntries([...allowed.groups].map(([k, g]) => [k, [g.name, g.codes]]))).toEqual(
      fixture.groups,
    );
  });

  const same = fixture.cases.filter((c) => !COMMA_GROUP.test(c.input));
  it.each(same.map((c) => [JSON.stringify(c.input), c.input, c.output] as const))(
    "expand %s like Python",
    (_label, input, output) => {
      expect(expandLines(input, allowed)).toEqual(output);
    },
  );

  it("decision 44: a group name with a comma is recognised (Python splits it)", () => {
    const python = fixture.cases.find((c) => c.input === "Buffer (DFX,UBY)")!;
    expect(python.output).toEqual(["(DFX", "BUFFER", "UBY)"]);
    expect(expandLines("Buffer (DFX,UBY)", allowed)).toEqual(["DFX", "UBY"]);
    expect(expandLines("buffer (dfx, uby); DSM", allowed)).toEqual(["DFX", "DSM", "UBY"]);
  });
});

describe("Use for - helpers", () => {
  it("norm works like Python norm()", () => {
    expect(norm("  Jig Loader:  ")).toBe("jig loader");
    expect(norm(null)).toBe("");
  });
  it("without a list nothing is checked, words are still split", () => {
    expect(expandLines("dsm hirata mag", null)).toEqual(["DSM", "HIRATA", "MAG"]);
  });
  it("text for SAP and problems", () => {
    expect(expandLines("ecp; dsm", allowed).join(", ")).toBe("DSM, ECP");
    expect(useForProblems(["DSM", "LINE"], allowed)).toEqual(["Not in the tool line list: LINE"]);
    expect(useForProblems(["N/A", "DSM"], allowed)).toEqual(["N/A must be the only entry"]);
    expect(useForProblems(["N/A"], allowed)).toEqual([]);
  });
  it("inactive lines and groups with unknown codes are left out", () => {
    const t = buildToolLines([
      { code: "AAA", kind: "line", active: true },
      { code: "BBB", kind: "line", active: false },
      { code: "Group One", kind: "group", members: ["AAA", "BBB"], active: true },
    ]);
    expect([...t.lines.keys()]).toEqual(["AAA", "N/A"]);
    expect(t.groups.size).toBe(0);
  });
});
