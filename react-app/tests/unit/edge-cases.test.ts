/** M13.3: what the rules do with empty, unusual or wrong values. Nothing may break or guess silently. */
import { describe, expect, it } from "vitest";
import { leadTime, quotesToCheck, topSuppliers, waiting } from "../../src/domain/dashboard";
import { checkDuplicates, descPattern, partPatterns, type DupModes } from "../../src/domain/duplicates";
import {
  parseCharMap,
  parseClasses,
  parseGlossary,
  parseSapProfile,
  parseToolLines,
} from "../../src/domain/reference-parsers";
import { explain, logInfo, parseSapLog } from "../../src/domain/sap-log";
import { monitorRows, robotSilent, runSummaries, type MonitorPart } from "../../src/domain/sap-monitor";
import { REQUEST_MAGIC, RESULTS_MAGIC, readResultLines } from "../../src/domain/sap-request";
import {
  charmapPairs,
  charValues,
  mainValues,
  mm01Screens,
  poTextDe,
  poTextEn,
  sapNum,
  toFloat,
  valuationValues,
} from "../../src/domain/sap-values";
import {
  decodeProfile,
  encodeProfile,
  normaliseSetting,
  SETTINGS,
  validateSetting,
  type SettingDef,
} from "../../src/domain/settings-registry";
import { Translator } from "../../src/domain/translator";

const today = new Date(2026, 11, 23);

describe("values for SAP", () => {
  const row = { mfr_part_no: "X-1", desc_en: "Valve", desc_de: "Ventil", moq: 5, base_uom: "pcs" };

  it("numbers: German and English notation, nothing, and text that is no number", () => {
    expect(toFloat("1.234,5")).toBe(1234.5);
    expect(toFloat("2,5")).toBe(2.5);
    expect(toFloat(Infinity)).toBeNull();
    expect(sapNum("", ",")).toBe("");
    expect(sapNum(12.4, ",")).toBe("12,4");
    expect(() => toFloat("abc")).toThrow(/could not convert/);
  });

  it("an empty SAP profile gives empty fields, never another value", () => {
    const main = mainValues({ ...row, part_category: "New part" }, {}, today);
    expect(main).toMatchObject({ valuation_class: "", price_control: "", division: "", min_lot_size: null });
    expect(main.valid_from).toBe("23.12.2026");
    for (const which of ["NEW", "UNV"] as const)
      for (const part_category of ["New part", "Consumable", ""])
        expect(valuationValues({ ...row, part_category }, {}, which)).toEqual({
          valuation_class: "",
          price_control: "",
          moving_price: "",
        });
  });

  it("purchase order texts: own text, template, minimum order", () => {
    expect(poTextEn(row, {})).toBe("X-1\nValve");
    expect(poTextEn({ ...row, moq: 2.5 }, { moq_use: "po text" })).toBe("X-1\nValve\nMOQ: 2,5 PCS");
    expect(poTextEn({ ...row, po_text_en: "Moq is 5" }, { moq_use: "PO_TEXT" })).toBe("Moq is 5");
    // only the lines the app added itself: they stay rather than an empty text
    expect(poTextEn({ ...row, po_text_en: "Quote 123" }, {})).toBe("Quote 123");
    expect(poTextDe(row, {})).toBe("X-1\nVentil");
    expect(poTextDe({ ...row, desc_de: "" }, {})).toBe("");
    expect(() => poTextEn(row, { po_text_en_template: "{unknown}" })).toThrow(/template is invalid/);
  });

  it("extra characteristics: the material group of the class is never set against the rule", () => {
    const r = {
      extra_chars: "Colour=red; no value; Material Group=3602; Empty=",
      material_group: "3601 - X",
    };
    const off = charValues(r, {}, []);
    expect(off.values).toEqual({ colour: "red" });
    expect(off.warnings[0]).toContain("is left empty");
    const on = charValues(r, { class_material_group: "Y" }, []);
    expect(on.values).toEqual({ colour: "red", "material group": "3601" });
    expect(on.warnings[0]).toContain("Basic Data 1 material group");
    const own = charValues({ extra_chars: "Material Group=3602" }, { class_material_group: "Y" }, []);
    expect(own.values["material group"]).toBe("3602");
  });

  it("the copy view shows English where the German text is missing", () => {
    const screens = mm01Screens(
      { ...row, desc_de: "" },
      { class_material_group: "Y", extra_desc_languages: "" },
      [],
      today,
    );
    const de = screens.find((s) => s.id === "poText")!.fields[1]!;
    expect([de.label, de.value]).toEqual(["DE", "X-1\nValve"]);
    expect(screens.find((s) => s.id === "descriptions")!.fields).toHaveLength(1);
  });

  it("class fields find their column also when only the start of the header fits", () => {
    const columns = [{ key: "price", header: "Price, e.g. 12.50" }];
    expect(
      charmapPairs(
        [
          { characteristic: "Cost", part_field: "Price" },
          { characteristic: "Other", part_field: "Nothing" },
        ],
        columns,
      ),
    ).toEqual([["Cost", "price"]]);
  });
});

describe("duplicates", () => {
  const modes: DupModes = { partNo: "STOP", description: "WARN", similarDescription: "WARN", words: 2 };
  const m = (matnr: string, partNo: string, desc: string, supplier = "") => ({
    matnr,
    partNo,
    desc,
    supplier,
  });

  it("an empty part finds nothing", () => {
    expect(partPatterns(null)).toEqual([]);
    expect(descPattern(undefined)).toBeNull();
    expect(checkDuplicates({}, [m("1", "", "")], modes)).toEqual({ stop: [], warn: [], hits: [], more: 0 });
  });

  it("same number stops, the same number inside a description too, a longer one only warns", () => {
    const run = (materials: ReturnType<typeof m>[]) =>
      checkDuplicates({ mfr_part_no: "AB-1234", manufacturer_no: "0042", desc_en: "" }, materials, modes);
    expect(run([m("600", "AB-1234", "Valve", "42")]).stop[0]).toContain("same supplier");
    expect(run([m("601", "", "Valve AB-1234 blue")]).stop[0]).toContain("in its description");
    expect(run([m("602", "", "Valve AB-12345")]).stop).toEqual([]);
    expect(run([m("602", "", "Valve AB-12345")]).warn[0]).toContain("similar part number in description");
    expect(run([m("603", "XAB-1234-9", "")]).warn[0]).toContain("similar Mfr Part Number");
  });

  it("checks that are off stay silent; many similar ones are counted", () => {
    const list = Array.from({ length: 8 }, (_, i) => m(String(i), "", `Valve blue ${i}`));
    const r = checkDuplicates({ desc_en: "Valve blue" }, [...list, m("9", "", "valve  BLUE")], modes);
    expect(r.more).toBe(3);
    expect(r.warn.at(-1)).toContain("3 more");
    expect(r.hits.some((h) => h.text.includes("same description"))).toBe(true);
    const off = { ...modes, partNo: "OFF", description: "OFF", similarDescription: "OFF" } as const;
    expect(checkDuplicates({ mfr_part_no: "A", desc_en: "Valve blue" }, list, off).hits).toEqual([]);
    const only = checkDuplicates({ desc_en: "Valve blue" }, [m("9", "", "Valve blue")], {
      ...modes,
      description: "OFF",
    });
    expect(only.hits).toEqual([]);
  });
});

describe("what SAP said", () => {
  it("unknown messages are shown as they are, each one once, long ones cut", () => {
    expect(explain(null)).toEqual([]);
    expect(explain("popup: Save? | popup: Save?")).toEqual([{ k: "popup", v: "Save?" }]);
    expect(explain("Something new")).toEqual([{ k: "other", v: "Something new" }]);
    expect(explain("x".repeat(300))[0]!.v).toHaveLength(160);
    expect(explain("class status 2: not released")).toEqual([{ k: "classStatus", v: "not released" }]);
    expect(explain("UNV was already in SAP - not changed")).toEqual([{ k: "thereUnv" }]);
    expect(explain("'Use for' NOT written - no field")).toEqual([{ k: "useFor" }]);
  });

  const at = (s: string) => `23.12.2026 11:00:00  ${s}`;
  it("a log that just ends says so, with the part it stopped at", () => {
    const log = parseSapLog(
      [
        at("Request file: C:\\x\\SAP_request_1.txt"),
        "a line without a time",
        at("before any part"),
        at("Part: Valve  (X-1)"),
        at("searched 'X-1': 0 hits"),
      ].join("\r\n"),
    );
    expect(log).toMatchObject({ file: "SAP_request_1.txt", stopped: "?", stoppedAt: "Valve", seconds: null });
  });

  it("a part finished in a second run keeps its search from the first one; unknown parts are left out", () => {
    const part = { name: "a", part_no: "1", matnr: "", steps: {}, po: null, done: true };
    const info = logInfo(
      {
        file: "",
        seconds: 1,
        stopped: "",
        stoppedAt: "",
        parts: [
          { ...part, searches: [["1", 0]], steps: { main: 5 } },
          { ...part, searches: [], steps: { NEW: 2 } },
          { ...part, name: "unknown", searches: [["x", 1]] },
        ],
      },
      (p) => (p.name === "a" ? "id" : undefined),
    );
    expect(info.parts).toEqual({ id: { searches: [["1", 0]], steps: { main: 5, NEW: 2 } } });
  });

  it("a very long run still fits into one SharePoint field: searches without a hit go first", () => {
    const parts = Array.from({ length: 900 }, (_, i) => ({
      name: String(i),
      part_no: "",
      matnr: "",
      steps: {},
      po: null,
      done: true,
      searches: [
        ["x".repeat(60), 0],
        ["y", 1],
      ] as [string, number][],
    }));
    const info = logInfo({ file: "", seconds: 1, stopped: "", stoppedAt: "", parts }, (p) => p.name);
    expect(info.parts["5"]!.searches).toEqual([["y", 1]]);
  });

  it("a results file of another kind or format is refused with the reason", () => {
    expect(readResultLines("").problem).not.toBe("");
    expect(readResultLines(`${REQUEST_MAGIC}\t1`).problem).not.toBe("");
    expect(readResultLines(`${RESULTS_MAGIC}\t9`).problem).toContain("format 9");
    expect(readResultLines(RESULTS_MAGIC).problem).toContain("format ?");
  });
});

describe("SAP Monitor with records that hold only what they must", () => {
  const run = { id: "HO-1", part_ids: ["p1", "gone"], result_rows: null, exported_at: null };
  const part = (p: Partial<MonitorPart>) => ({ id: "p1", status: "in_handover", ...p }) as MonitorPart;

  it("shows the run and its parts", () => {
    const rows = monitorRows([run as never], [part({ handover_batch_id: "HO-1" })], () => "Valve");
    expect(rows.find((r) => r.name === "Valve")).toMatchObject({ outcome: "waiting", system: "", matnr: "" });
    const [sum] = runSummaries([run as never, { ...run, id: "HO-2", part_ids: null } as never], rows);
    expect(sum).toMatchObject({ file: "", by: "", at: "", system: "" });
  });

  it("a part SAP refused as a duplicate is told apart from a failed one", () => {
    const outcome = (sap_message: string) =>
      monitorRows([], [part({ status: "ready_for_sap", sap_message })], () => "Valve")[0]?.outcome;
    expect(outcome("Already in SAP: 6000001")).toBe("duplicate");
    expect(outcome("Plant is missing")).toBe("failed");
  });

  it("only a robot that is working can be silent", () => {
    const now = new Date("2026-12-23T12:00:00Z");
    const long = "2026-12-23T01:00:00Z";
    for (const state of ["done", "failed"] as const)
      expect(robotSilent({ state, started: long, since: long } as never, 1, now)).toBe(false);
    expect(robotSilent({ state: "waiting", started: "", since: long } as never, 1, now)).toBe(true);
  });
});

describe("dashboard with parts that hold only what they must", () => {
  const part = { id: "p1", status: "to_fill", created_at: "", desc_en: null } as never;
  it("does not break on missing dates, names and quotes", () => {
    expect(waiting([part], today)[0]!.days).toBe(0);
    expect(topSuppliers([part])).toEqual([]);
    expect(leadTime([part], [])).toBeTruthy();
    const quotes = [
      { id: "Q-1", file_name: null, archived_at: null },
      { id: "Q-2", file_name: "b.pdf", archived_at: "2026-12-01T00:00:00Z" },
    ];
    const lines = ["Q-1", "Q-2"].map((quote_id) => ({ quote_id, check: "ERROR" }));
    expect(quotesToCheck(quotes as never, lines as never).map((q) => q.id)).toEqual(["Q-1"]);
  });
});

describe("reference files", () => {
  it("a missing sheet or column is named", () => {
    expect(() => parseClasses({})).toThrow(/Sheet1 not found/);
    expect(() => parseClasses({ Sheet1: [["Keyword"]] })).toThrow(/"Class" not found/);
    expect(() => parseClasses({ Sheet1: [["Class"]] })).toThrow(/"Keyword" not found/);
  });

  it("classes without language and type, switched off with a tick box", () => {
    expect(
      parseClasses({
        Any: [
          ["Class", "Keyword", "Active (Y/N)"],
          ["ECL_B_1", "Valve", false],
          ["ECL_B_2", "Pump", null],
          [null, "no class", null],
        ],
      }),
    ).toMatchObject([
      { class_name: "ECL_B_1", active: false, language: null, class_type: null },
      { class_name: "ECL_B_2", active: true },
    ]);
  });

  it("tool lines: what is left out is listed with the reason", () => {
    const { records, skipped } = parseToolLines({
      Lines: [
        ["Abbreviation", "Name", "Kind"],
        ["DFX", "Drilling", "line"],
        ["DFX", "twice", ""],
        ["UBY", "", "NAME"],
        ["", "no code", ""],
        ["N/A", "", ""],
        ["DFX, UBY", "Both", ""],
        ["UBY, DFX", "Both", ""],
        ["DFX, ZZZ", "Unknown one", ""],
        ["(DFX)", "", ""],
      ],
    });
    expect(records.map((r) => [r.code, r.kind])).toEqual([
      ["DFX", "line"],
      ["UBY", "name"],
      ["N/A", "na"],
      ["Both", "group"],
    ]);
    expect(skipped).toEqual(["(DFX)", "Both (duplicate name)", "Unknown one (DFX, ZZZ: unknown line)"]);
  });

  it("tool lines whose headers are not known: first and second column", () => {
    const { records } = parseToolLines({
      Lines: [
        ["A", "B"],
        ["DFX", "Drilling"],
      ],
    });
    expect(records[0]).toMatchObject({ code: "DFX", meaning: "Drilling" });
  });

  it("glossary, class fields and SAP profile with gaps", () => {
    expect(parseGlossary({})).toEqual([]);
    const g = parseGlossary({
      Glossary: [
        ["English", "German", "Note", "SAP"],
        ["valve", "Ventil"],
        ["only English", ""],
      ],
      Learned: [
        ["Description EN", "Description DE", "SAP", "Note"],
        ["ball valve", "Kugelhahn"],
        ["", "x"],
      ],
    });
    expect(g.map((x) => [x.en, x.source, x.note, x.sap_matnr])).toEqual([
      ["valve", "seed", null, null],
      ["ball valve", "learned", null, null],
    ]);
    expect(parseCharMap({ CharMap: [["h"], ["Use for", "lines"], ["", ""], ["help", "text"]] })).toHaveLength(
      1,
    );
    expect(parseSapProfile({ Defaults: [["h"], ["division", "", ""], ["", "x", ""]] })).toMatchObject({
      name: "HTB3 / 0230",
      plant: "0230",
    });
  });
});

describe("translator", () => {
  const tr = new Translator([
    { en: "valve", de: "Ventil", source: "seed" },
    { en: "", de: "leer", source: "seed" },
    { en: "ball valve", de: "Kugelhahn", source: "learned" },
  ] as never);
  it("nothing in, nothing out; a learned pair wins", () => {
    expect(tr.translate(null as never).text).toBe("");
    expect(tr.toEnglish(null as never).text).toBe("");
    expect(tr.translate("Ball valve").text).toBe("Kugelhahn");
    expect(tr.toEnglish("Kugelhahn").text.toLowerCase()).toBe("ball valve");
  });
  it("a text that is too long is kept whole and marked", () => {
    const long = tr.translate(`valve ${"ABCDEFGH1 ".repeat(6)}`);
    expect(long.note).toContain("TOO LONG");
  });
});

describe("settings", () => {
  const base = { key: "x", group: "workflow", default: null } as const;
  const def = (d: object) => ({ ...base, ...d }) as unknown as SettingDef;
  const text = def({ kind: "text", maxLength: 5 });
  const list = def({ kind: "list", item: /^[A-Z]+$/, itemHint: "letters", upper: true, default: ["A"] });
  const template = def({ kind: "template", maxLength: 30, tokens: ["desc_en"] });
  const int = def({ kind: "int", min: 1, max: 9 });

  it.each([
    [def({ kind: "bool" }), "yes", "Choose on or off"],
    [int, null, "Enter a number"],
    [int, 1.5, "whole number"],
    [int, 10, "from 1 to 9"],
    [def({ kind: "choice", options: ["A"] }), "B", "Choose one of: A"],
    [text, 5, "Enter a text"],
    [text, " ", "cannot be empty"],
    [text, "123456", "At most 5"],
    [template, "", "cannot be empty"],
    [template, "x".repeat(31), "At most 30"],
    [template, "{desc_en", "braces must be in pairs"],
    [template, "{other}", "Unknown placeholder: {other}"],
    [list, "A", "Enter a list"],
    [list, [], "at least one"],
    [list, ["A", "1"], '"1" is not valid (letters)'],
    [list, ["A", "A"], "listed twice"],
  ])("%# refuses a wrong value", (d, value, message) => {
    expect(validateSetting(d, value)).toContain(message);
  });

  it("a value in the SAP profile that nobody can read becomes the default and is reported", () => {
    const bool = def({ kind: "bool", default: true });
    expect(decodeProfile(bool, "maybe")).toEqual({ value: true, invalid: true });
    expect(decodeProfile(bool, undefined)).toEqual({ value: false, invalid: false });
    expect(decodeProfile(def({ kind: "int", min: 1, max: 9, optional: true }), "")).toEqual({
      value: null,
      invalid: false,
    });
    expect(decodeProfile(int, "abc")).toEqual({ value: null, invalid: true });
    expect(decodeProfile(list, "a; b")).toEqual({ value: ["A", "B"], invalid: false });
  });

  it("what is written into the profile reads back the same", () => {
    for (const d of SETTINGS) {
      const back = decodeProfile(d, encodeProfile(d, d.default));
      expect(back.value, d.key).toEqual(d.default);
    }
    expect(encodeProfile(int, null)).toBe("");
    expect(encodeProfile(text, null)).toBe("");
    expect(normaliseSetting(list, [" a ", ""])).toEqual(["A"]);
    expect(normaliseSetting(int, 5)).toBe(5);
  });
});
