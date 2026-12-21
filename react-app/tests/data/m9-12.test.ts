/** M9.12: class suggestions (decision 98), Admin has every right (99), faster SAP script. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import ExcelJS from "exceljs";
import { beforeEach, describe, expect, it } from "vitest";
import { ClassSuggester } from "../../src/domain/class-suggest";
import { ALL_PERMISSIONS, permissionsOf } from "../../src/domain/permissions";
import { FILL_COLUMNS, TO_FILL_SHEET } from "../../src/domain/to-fill";
import type { RecordOf } from "../../src/domain/types";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { ensureSeeded } from "../../src/seed/load-seed";
import type { DataService } from "../../src/services/data-service";
import { loadPartRules } from "../../src/services/part-rules";
import { createPart } from "../../src/services/parts-service";
import { createLocalDataService } from "../../src/services/service-factory";
import { applyToFill, buildToFillWorkbook, previewToFill } from "../../src/services/to-fill-service";
import { sampleSeed } from "../sample/sample-db";

const seed = sampleSeed();
const classes = seed.entities.classes as unknown as { class_name: string; keyword: string }[];
const codeOf = (kw: string) => classes.find((c) => c.keyword === kw)!.class_name;
const now = new Date(2026, 11, 18, 9, 0);
let ds: DataService;
type Part = RecordOf<"parts">;

beforeEach(async () => {
  ds = createLocalDataService(new MemoryDriver(), { now: () => now, user: () => "kelly@x.invalid" });
  await ensureSeeded(ds, async () => structuredClone(seed));
});

describe("class from the words of the description", () => {
  const words = new ClassSuggester(classes);
  it.each([
    ["Bush", "SLEEVE, BUSHING"],
    ["Resin Washer", "WASHER, RING"],
    ["Gear motor", "GEAR MOTOR (UNCLASS.)"],
    ["Pin Holder", "HOLDER (AT&S)"],
    ["Side Guide", "GUIDES (AT&S)"],
    ["O-Ring 20x3", "O-RING"],
    ["Flow meter", "FLOWMETER (SUSP. SPHERE)"],
    ["Seal for pump", "SEAL (OTHER)"],
    ["Pneumatic cylinder", "CYLINDERS (PNEUMATICS)"],
    ["Suction cup silicone", "SUCTION CUP"],
  ])("%s -> %s", (text, keyword) => {
    expect(words.suggest(text)[0]).toMatchObject({ keyword, sure: true, from: "words" });
  });

  it("offers at most three; INDUCTIVE PROXIMITY SWITCH is one of them for an inductive sensor", () => {
    const tips = words.suggest("Inductive sensor");
    expect(tips).toHaveLength(3);
    expect(tips.map((t) => t.keyword)).toContain("INDUCTIVE PROXIMITY SWITCH");
  });

  it("no guess where no class fits, only a weak one for Support Bar", () => {
    for (const t of ["Grommet", "Magnet", "", "M4"]) expect(words.suggest(t)).toEqual([]);
    expect(words.suggest("Support Bar").some((t) => t.sure)).toBe(false);
  });

  it("uses the second text only when the first one says nothing", () => {
    expect(words.suggest("Grommet", "Seal")[0]!.keyword).toBe("SEAL (OTHER)");
    expect(words.suggest("Bush", "Seal")[0]!.keyword).toBe("SLEEVE, BUSHING");
  });
});

describe("class from earlier parts", () => {
  const part = (desc_en: string, kw: string, sap_matnr: string, status = "created") => ({
    desc_en,
    class_name: codeOf(kw),
    sap_matnr,
    status,
  });
  it("the class of the newest created part with this description comes first", () => {
    const s = new ClassSuggester(classes, [
      part("Magnet", "CLAMP (OTHER)", "6020400"),
      part("magnet", "HOLDER (AT&S)", "6020438"),
    ]);
    expect(s.suggest("Magnet").map((t) => [t.keyword, t.from])).toEqual([
      ["HOLDER (AT&S)", "part"],
      ["CLAMP (OTHER)", "part"],
    ]);
    expect(s.suggest("Magnet 20 mm")[0]!.keyword).toBe("HOLDER (AT&S)");
  });

  it("a part SAP refused or that is not created yet teaches nothing", () => {
    const s = new ClassSuggester(classes, [
      part("Magnet", "HOLDER (AT&S)", "", "ready_for_sap"),
      part("Magnet", "HOLDER (AT&S)", "", "cancelled"),
    ]);
    expect(s.suggest("Magnet")).toEqual([]);
  });
});

describe("Excel to fill: suggested class and Class OK? (Y)", () => {
  let ws: ExcelJS.Worksheet;
  const col = (key: string) => {
    const head = FILL_COLUMNS.find((c) => c.key === key)!.head;
    for (let c = 1; c <= ws.columnCount; c++)
      if (String(ws.getCell(1, c).value).replace(/ \*$/, "") === head) return c;
    return 0;
  };
  async function book(...names: string[]) {
    const parts: Part[] = [];
    for (const desc_en of names) parts.push(await createPart(ds, { desc_en, sap_system: "C48" }));
    const { bytes } = await buildToFillWorkbook(ds, parts, true, now);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(bytes as unknown as ArrayBuffer);
    ws = wb.getWorksheet(TO_FILL_SHEET)!;
    const back = async () => {
      const data = new Uint8Array((await wb.xlsx.writeBuffer()) as ArrayBuffer);
      return previewToFill(ds, data, "f.xlsx", await loadPartRules(ds), "kelly", now);
    };
    return { parts, back };
  }

  it("the guess stands in the cell, the cell can be changed, and Still missing asks for the Y", async () => {
    await book("Bush", "Grommet");
    expect(ws.getCell(2, col("class_name")).value).toBe(`SLEEVE, BUSHING  |  ${codeOf("SLEEVE, BUSHING")}`);
    expect(ws.getCell(2, col("class_name")).protection.locked).toBe(false);
    expect(ws.getCell(2, col("class_ok")).protection.locked).toBe(false);
    expect(ws.getColumn(col("class_tip")).hidden).toBe(true);
    expect((ws.getCell(2, col("missing")).value as ExcelJS.CellFormulaValue).formula).toContain("Class OK?");
    // no guess: empty cell, normal dropdown, nothing to confirm
    expect(ws.getCell(3, col("class_name")).value).toBeNull();
    expect(ws.getCell(3, col("class_ok")).protection?.locked).not.toBe(false);
    expect((ws.getCell(3, col("missing")).value as ExcelJS.CellFormulaValue).formula).not.toContain(
      "Class OK?",
    );
  });

  it("without a guess for any part there is no column Class OK?", async () => {
    await book("Grommet");
    expect(col("class_ok")).toBe(0);
    expect(col("class_tip")).toBe(0);
  });

  it("without the Y the class is not taken and the part stays open", async () => {
    const { parts, back } = await book("Bush");
    const pv = await back();
    expect(pv.rows[0]!.fill).not.toHaveProperty("class_name");
    expect(pv.rows[0]!.missing).toContain("class_name");
    expect(pv.rows[0]!.filled.classOpen).toContain("SLEEVE, BUSHING");
    const lists = await loadPartRules(ds);
    await applyToFill(ds, pv, new Set(), { can: () => true, user: "kelly", lists });
    expect(await ds.repo("parts").get(parts[0]!.id)).toMatchObject({ status: "to_fill", class_name: null });
  });

  it("Y takes it; another class is taken without a Y", async () => {
    const { parts, back } = await book("Bush", "Resin Washer");
    ws.getCell(2, col("class_ok")).value = "Y";
    ws.getCell(3, col("class_name")).value = `HOLDER (AT&S)  |  ${codeOf("HOLDER (AT&S)")}`;
    const pv = await back();
    const lists = await loadPartRules(ds);
    await applyToFill(ds, pv, new Set(), { can: () => true, user: "kelly", lists });
    const cls = async (i: number) => (await ds.repo("parts").get(parts[i]!.id))!.class_name;
    expect(await cls(0)).toBe(codeOf("SLEEVE, BUSHING"));
    expect(await cls(1)).toBe(codeOf("HOLDER (AT&S)"));
  });
});

it("the role Admin has every right, also one added after the role was saved", () => {
  const roles = [
    { name: "Admin", permissions: ["audit.view"] },
    { name: "Manager", permissions: ["audit.view"] },
  ];
  expect(permissionsOf(roles, ["admin"]).size).toBe(ALL_PERMISSIONS.length);
  expect(permissionsOf(roles, ["Manager"]).size).toBe(1);
});

describe("SAP script: fewer searches, the class in the log", () => {
  const script = readFileSync(
    resolve(import.meta.dirname, "../../public/sap-script/create_in_sap.vbs"),
    "latin1",
  ).replace(/\r\n/g, "\n");
  const from = script.indexOf("\nFunction DuplicateCheck(");
  const dup = script.slice(from, script.indexOf("\nEnd Function", from));

  it("one wide search first; with no hit no other search by part number", () => {
    const wide = dup.indexOf("DupSearch(TAB_MFR, FIELD_MFR, wide)");
    expect(wide).toBeGreaterThan(0);
    expect(wide).toBeLessThan(dup.indexOf("DupSearch(TAB_MFR, FIELD_MFR, pat)"));
    expect(dup).toContain("If nothingThere Then pats.RemoveAll");
    expect(dup.match(/Not found And Not nothingThere/g)).toHaveLength(2);
  });

  it("the wide search finds whatever the exact ones find", () => {
    // SAP pattern as in the script, * = anything
    const each = (k: string) => new RegExp(`^.*${[...k].join(".*")}.*$`);
    for (const no of ["320A272M04101", "320-A272-M04-101", "320 A272 M04 101", "X320-A272-M04-101-B"])
      expect(no).toMatch(each("320A272M04101"));
  });

  it("writes the class of every part into the log", () => {
    expect(script).toContain('LogLine "  class: " & p("class")');
  });
});
