import {
  parseCharMap,
  parseClasses,
  parseExchangeRates,
  parseSapProfile,
  parseToolLines,
} from "../../src/domain/reference-parsers";

describe("tool lines (Python load_tool_lines rules)", () => {
  const wb = {
    Lines: [
      ["Abbreviations", "Process Names"],
      ["DSM", "Desmear"],
      ["ELP", "Electroless"],
      ["ENY", "ENEPIG"],
      ["Hirata", "Loadport"],
      ["Hirata", "Buffer"],
      ["DSM, ELP, ENY", "Manual Basket Loader/Unloader"],
      ["(DSM, XXX)", "Broken group"],
      ["HIRATA MAG", "Hirata Magazine - several lines"],
      ["DSM, ELP", ""],
    ],
  };
  const { records, skipped } = parseToolLines(wb);
  const by = Object.fromEntries(records.map((r) => [r.code, r]));

  it("one code = one line, first meaning wins, codes upper case", () => {
    expect(by.HIRATA).toMatchObject({ kind: "line", meaning: "Loadport" });
    expect(records.filter((r) => r.code === "HIRATA")).toHaveLength(1);
  });
  it("names with spaces or 'several lines' are names", () => {
    expect(by["HIRATA MAG"]?.kind).toBe("name");
  });
  it("several codes = a group named after its meaning, only with known codes", () => {
    expect(by["Manual Basket Loader/Unloader"]).toMatchObject({
      kind: "group",
      members: ["DSM", "ELP", "ENY"],
    });
    expect(skipped).toEqual(["DSM, ELP", "Broken group (DSM, XXX: unknown line)"]);
  });
  it("N/A is always there", () => {
    expect(by["N/A"]?.kind).toBe("na");
  });
});

describe("other parsers", () => {
  it("classes need a Class column and skip empty rows", () => {
    expect(
      parseClasses({
        Sheet1: [
          ["Keyword", "Language", "Ty.", "Class"],
          ["MOTOR", "EN", 1, "ECL_B_1"],
          [null, null, null, null],
        ],
      }),
    ).toEqual([{ class_name: "ECL_B_1", keyword: "MOTOR", language: "EN", class_type: "1", active: true }]);
    expect(() => parseClasses({ Sheet1: [["Keyword"]] })).toThrow(/Class/);
  });
  it("CharMap stops at the first empty row (help text below)", () => {
    expect(
      parseCharMap({
        CharMap: [
          ["Characteristic", "Filled from"],
          ["A", "x"],
          [null, null],
          ["help text", null],
        ],
      }),
    ).toEqual([{ characteristic: "A", part_field: "x" }]);
  });
  it("SAP profile keeps value and note per setting", () => {
    const p = parseSapProfile({
      Defaults: [
        ["Setting", "Value", "Note"],
        ["plant", "0230", "Org"],
        ["storage_type", "E23", "check!"],
      ],
    });
    expect(p).toEqual({
      name: "HTB3 / 0230",
      plant: "0230",
      values: { plant: { value: "0230", note: "Org" }, storage_type: { value: "E23", note: "check!" } },
    });
  });
  it("exchange rates ignore comments and accept a decimal comma", () => {
    expect(parseExchangeRates("# EUR per unit\nJPY=0.0061\n\nusd = 0,92\n")).toEqual([
      { currency: "JPY", rate_to_eur: 0.0061, valid_from: null },
      { currency: "USD", rate_to_eur: 0.92, valid_from: null },
    ]);
  });
});
