/**
 * M9.1 To-fill Excel (decision 84): download the ticked To fill parts as Excel, fill it, drop it back.
 * Rules: empty app fields take the Excel value; different values are conflicts the user picks; partly filled rows
 * are saved; complete rows are submitted; German OK = Y confirms the German text; Filled by / Remarks go to remarks.
 */
import ExcelJS from "exceljs";
import { beforeEach, describe, expect, it } from "vitest";
import {
  columnsFor,
  FILL_COLUMNS,
  mergeRow,
  readFillFile,
  TO_FILL_SHEET,
  toFillFileName,
} from "../../src/domain/to-fill";
import type { RecordOf } from "../../src/domain/types";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { ensureSeeded } from "../../src/seed/load-seed";
import type { DataService } from "../../src/services/data-service";
import { readWorkbook } from "../../src/services/excel-read";
import { loadPartRules } from "../../src/services/part-rules";
import { createLocalDataService } from "../../src/services/service-factory";
import { applyToFill, buildToFillWorkbook, previewToFill } from "../../src/services/to-fill-service";
import { sampleSeed } from "../sample/sample-db";

const seed = sampleSeed();
const today = new Date(2026, 11, 11, 10, 5);
const all = () => true;
let ds: DataService;
type Part = RecordOf<"parts">;

beforeEach(async () => {
  ds = createLocalDataService(new MemoryDriver(), { now: () => today, user: () => "kelly@x.invalid" });
  await ensureSeeded(ds, async () => structuredClone(seed));
});

const toFill = async () => (await ds.repo("parts").all()).filter((p) => p.status === "to_fill");
/** The sheet the test works on: the columns differ per file (only what is missing), so find them by header. */
let sheet: ExcelJS.Worksheet;
const colOf = (key: string) => {
  const head = FILL_COLUMNS.find((c) => c.key === key)!.head;
  for (let c = 1; c <= sheet.columnCount; c++)
    if (String(sheet.getCell(1, c).value).replace(/ \*$/, "") === head) return c;
  return 0;
};

/** Download, change cells like a person in Excel, give the file back. */
async function roundTrip(
  parts: Part[],
  edit: (ws: ExcelJS.Worksheet, rowOf: (id: string) => number) => void,
) {
  const { bytes } = await buildToFillWorkbook(ds, parts);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes as unknown as ArrayBuffer);
  const ws = wb.getWorksheet(TO_FILL_SHEET)!;
  sheet = ws;
  const rowOf = (id: string) => {
    for (let r = 2; r <= ws.rowCount; r++) if (ws.getCell(r, colOf("id")).value === id) return r;
    throw new Error(`no row for ${id}`);
  };
  edit(ws, rowOf);
  return new Uint8Array((await wb.xlsx.writeBuffer()) as ArrayBuffer);
}

/** Values of a complete part (a Ready for SAP part of the test data), for filling a row. */
async function completeValues() {
  const ready = (await ds.repo("parts").all()).find((p) => p.status === "ready_for_sap")!;
  return ready;
}

const withoutMoq = (p: Part) => ds.repo("parts").update(p.id, { moq: null }, p.version);

describe("M9.1 To-fill Excel", () => {
  it("file name without a quote: To_fill_<n>_parts_<date>.xlsx", () => {
    expect(toFillFileName(today, [{ quote_id: null }, { quote_id: null }])).toBe(
      "To_fill_2_parts_2026-12-11.xlsx",
    );
  });

  it("writes one row per To fill part with the Python columns, dropdowns, hidden App ID and 'Still missing'", async () => {
    const parts = await toFill();
    const { bytes } = await buildToFillWorkbook(ds, parts);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(bytes as unknown as ArrayBuffer);
    const ws = wb.getWorksheet(TO_FILL_SHEET)!;
    sheet = ws;
    expect(ws.rowCount).toBe(parts.length + 1);
    expect(String(ws.getCell(1, colOf("class_name")).value)).toBe("Class (pick from list) *");
    expect(String(ws.getCell(1, colOf("filled_by")).value)).toBe("Filled by (name, optional)");
    expect(ws.getColumn(colOf("id")).hidden).toBe(true);
    const ids = parts.map((p) => p.id).sort();
    const inFile = Array.from({ length: parts.length }, (_, i) =>
      String(ws.getCell(i + 2, colOf("id")).value),
    );
    expect(inFile.sort()).toEqual(ids);
    const f = ws.getCell(2, colOf("missing")).value as ExcelJS.CellFormulaValue;
    expect(f.formula).toMatch(/^IF\(.*=0,"complete",/);
    expect(f.formula).toContain('"Class; "');
    for (const name of ["Classes", "Material groups", "Use for list", "Suppliers"])
      expect(wb.getWorksheet(name)?.rowCount).toBeGreaterThan(1);
    const dv = (ws as unknown as { dataValidations: { model: Record<string, ExcelJS.DataValidation> } })
      .dataValidations.model;
    const L = (k: string) => String.fromCharCode(64 + colOf(k));
    // exceljs reads the ranges back cell by cell
    expect(dv[`${L("class_name")}2`]).toMatchObject({
      type: "list",
      formulae: [expect.stringMatching(/^Classes!/)],
    });
    expect(dv[`${L("use_for")}2`]).toMatchObject({
      type: "list",
      formulae: [expect.stringMatching(/^'Use for list'!/)],
    });
    expect(dv[`${L("desc_en")}2`]).toMatchObject({ type: "textLength", formulae: [40] });
  });

  it("M9.3: only the missing columns; filled cells grey and locked, empty ones open; sheet protected", async () => {
    await withoutMoq((await toFill())[1]!);
    const parts = await toFill();
    const { bytes } = await buildToFillWorkbook(ds, parts);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(bytes as unknown as ArrayBuffer);
    sheet = wb.getWorksheet(TO_FILL_SHEET)!;
    const heads = Array.from({ length: sheet.columnCount }, (_, i) => String(sheet.getCell(1, i + 1).value));
    // gone for good: Source, Description as quoted, Manufacturer name
    for (const h of ["Source (quote / list)", "Description as quoted", "Manufacturer name"])
      expect(heads).not.toContain(h);
    // all test parts have a part category -> no column; the MOQ is missing for one -> column
    expect(colOf("part_category")).toBe(0);
    expect(colOf("moq")).toBeGreaterThan(0);
    // the reorder point is the MOQ, nobody fills it (decision 123)
    expect(heads.join()).not.toMatch(/reorder/i);
    expect(heads.slice(0, 1)).toEqual(["Still missing"]);
    expect(colOf("desc_en")).toBeGreaterThan(0);
    expect(colOf("mfr_part_no")).toBeGreaterThan(0);
    const sensor = parts.find((p) => p.moq)!;
    const other = parts.find((p) => p.moq == null)!;
    const rowOf = (id: string) => {
      for (let r = 2; r <= sheet.rowCount; r++) if (sheet.getCell(r, colOf("id")).value === id) return r;
      return 0;
    };
    expect(sheet.getCell(rowOf(sensor.id), colOf("moq")).protection?.locked).not.toBe(false); // locked = Excel default
    expect(sheet.getCell(rowOf(other.id), colOf("moq")).protection?.locked).toBe(false);
    expect(sheet.getCell(rowOf(sensor.id), colOf("filled_by")).protection?.locked).toBe(false);
    expect((sheet as unknown as { sheetProtection?: { sheet?: boolean } }).sheetProtection?.sheet).toBe(true);
  });

  it("only parts in To fill go into the file", async () => {
    const ready = (await ds.repo("parts").all()).filter((p) => p.status === "ready_for_sap");
    await expect(buildToFillWorkbook(ds, ready)).rejects.toThrow(/No part is waiting to be filled/);
  });

  it("refuses a file that is not a To-fill file", async () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet("Parts").addRow(["x"]);
    const lists = await loadPartRules(ds);
    const bytes = new Uint8Array((await wb.xlsx.writeBuffer()) as ArrayBuffer);
    await expect(previewToFill(ds, bytes, "x.xlsx", lists, "kelly")).rejects.toThrow(/not a To-fill file/);
    expect(readFillFile({}).problem).toMatch(/No sheet/);
  });

  it("merge: empty app fields take the Excel value, different values are conflicts, same values nothing", () => {
    const part = {
      desc_en: "Sensor",
      class_name: "ECL_B_27279090",
      price: 56.92,
      manufacturer_no: "",
      de_state: "suggested",
      desc_de: "Sensor DE",
    };
    const m = mergeRow(part, {
      row: 2,
      id: "x",
      values: {
        desc_en: "Sensor M12",
        class_name: "Inductive sensor  |  ECL_B_27279090",
        price: "56.92",
        manufacturer_no: "360286 - ACME GmbH",
      },
      deOk: true,
      enOk: false,
      filledBy: "",
      remarks: "",
    });
    expect(m.fill).toEqual({ manufacturer_no: "360286 - ACME GmbH" });
    expect(m.conflicts).toEqual([{ field: "desc_en", app: "Sensor", excel: "Sensor M12" }]);
    expect(m.confirmDe).toBe(true);
  });

  it("a suggested text is replaced by the one typed in the Excel and counts as checked; Y keeps it", () => {
    const part = { desc_en: "Elbow", desc_en_suggested: true, desc_de: "Winkel", de_state: "suggested" };
    const row = { row: 2, id: "x", deOk: false, enOk: false, filledBy: "", remarks: "" };
    expect(mergeRow(part, { ...row, values: { desc_en: "Male elbow", desc_de: "Winkel" } })).toEqual({
      fill: { desc_en: "Male elbow" },
      conflicts: [],
      confirmDe: false,
      confirmEn: true,
    });
    expect(
      mergeRow(part, { ...row, deOk: true, enOk: true, values: { desc_en: "Elbow", desc_de: "Winkel" } }),
    ).toEqual({ fill: {}, conflicts: [], confirmDe: true, confirmEn: true });
    // checked in the app meanwhile: both texts are shown and the user picks
    const checked = { ...part, desc_en_suggested: false, de_state: "confirmed" };
    expect(mergeRow(checked, { ...row, values: { desc_en: "Male elbow" } }).conflicts).toHaveLength(1);
  });

  it("English OK? is in the file only while an English text is a suggestion", () => {
    const keys = (p: object) => columnsFor([p as never]).map((c) => c.key);
    expect(keys({ desc_en: "Elbow", desc_en_suggested: true })).toContain("en_ok");
    expect(keys({ desc_en: "Elbow", desc_en_suggested: false })).not.toContain("en_ok");
  });

  it("round trip: complete row submitted, partly filled row saved in To fill, conflict kept unless picked", async () => {
    const parts = await toFill();
    const a = parts[0]!;
    const b = await withoutMoq(parts[1]!);
    const full = await completeValues();
    const bytes = await roundTrip([a, b], (ws, rowOf) => {
      const ra = rowOf(a.id);
      const set = (r: number, k: string, v: ExcelJS.CellValue) => (ws.getCell(r, colOf(k)).value = v);
      // only the columns with something missing are in the file
      for (const k of [
        "base_uom",
        "material_group",
        "class_name",
        "use_for",
        "manufacturer_no",
        "country_origin",
        "moq",
        "planned_deliv_time",
        "part_category",
        "price",
        "mfr_part_no",
      ]) {
        if (!colOf(k)) continue;
        const cur = ws.getCell(ra, colOf(k)).value;
        if (cur === null || cur === "") set(ra, k, (full as unknown as Record<string, ExcelJS.CellValue>)[k]);
      }
      if (!ws.getCell(ra, colOf("desc_de")).value) set(ra, "desc_de", "Sensor");
      set(ra, "de_ok", "Y");
      set(ra, "filled_by", "Anna");
      set(ra, "remarks", "checked with the supplier");
      // row b: one field only, and a different description than the app
      const rb = rowOf(b.id);
      set(rb, "moq", 2);
      set(rb, "desc_en", "Changed in Excel");
    });
    const lists = await loadPartRules(ds);
    const pv = await previewToFill(ds, bytes, "To_fill_test.xlsx", lists, "kelly", today);
    const pa = pv.rows.find((r) => r.id === a.id)!;
    const pb = pv.rows.find((r) => r.id === b.id)!;
    expect(pa.outcome, pa.detail.join(" / ")).toBe("submit");
    expect(pa.confirmDe).toBe(true);
    expect(pa.remark).toBe(
      "2026-12-11 kelly: To-fill Excel To_fill_test.xlsx, filled by Anna - checked with the supplier",
    );
    expect(pb.outcome).toBe("missing");
    expect(pb.fill).toMatchObject({ moq: "2" });
    expect(pb.conflicts).toEqual([{ field: "desc_en", app: b.desc_en, excel: "Changed in Excel" }]);

    // nothing saved by the preview
    expect((await ds.repo("parts").get(a.id))!.status).toBe("to_fill");

    const res = await applyToFill(ds, pv, new Set(), { can: all, user: "kelly", lists });
    expect(res.submitted.map((p) => p.id)).toEqual([a.id]);
    const sa = (await ds.repo("parts").get(a.id))!;
    expect(sa.status).toBe("ready_for_sap");
    expect(sa.de_state).toBe("confirmed");
    expect(sa.remarks).toContain("filled by Anna - checked with the supplier");
    const sb = (await ds.repo("parts").get(b.id))!;
    expect(sb.status).toBe("to_fill");
    expect(sb).toMatchObject({ moq: 2, reorder_point: 2 });
    expect(sb.desc_en).toBe(b.desc_en); // conflict: the app value stays
    expect(res.saved.map((p) => p.id)).toEqual([b.id]);
  });

  it("the user can pick the Excel value of a conflict", async () => {
    const [b] = await toFill();
    const bytes = await roundTrip([b!], (ws, rowOf) => {
      ws.getCell(rowOf(b!.id), colOf("desc_en")).value = "Picked from Excel";
    });
    const lists = await loadPartRules(ds);
    const pv = await previewToFill(ds, bytes, "f.xlsx", lists, "kelly", today);
    const row = pv.rows[0]!;
    await applyToFill(ds, pv, new Set([`${row.row}:desc_en`]), { can: all, user: "kelly", lists });
    expect((await ds.repo("parts").get(b!.id))!.desc_en).toBe("Picked from Excel");
  });

  it("skips rows of parts that left To fill, unknown App IDs and repeated rows", async () => {
    const [a] = await toFill();
    const bytes = await roundTrip([a!], (ws) => {
      ws.getCell(3, colOf("id")).value = "SP-NOT-THERE";
      ws.getCell(4, colOf("id")).value = a!.id;
    });
    await ds.repo("parts").update(a!.id, { status: "cancelled" } as never, a!.version);
    const lists = await loadPartRules(ds);
    const pv = await previewToFill(ds, bytes, "f.xlsx", lists, "kelly", today);
    expect(pv.rows.map((r) => r.outcome)).toEqual(["skipped", "skipped", "skipped"]);
    expect(pv.rows.map((r) => r.detail[0])).toEqual([
      "Already filled before - nothing is changed",
      "Part not found (deleted, or the App ID was changed)",
      "The same App ID is in an earlier row of the file",
    ]);
  });

  it("reads the file back through the app's Excel reader (numbers as typed)", async () => {
    const a = await withoutMoq((await toFill())[0]!);
    const bytes = await roundTrip([a!], (ws, rowOf) => {
      ws.getCell(rowOf(a!.id), colOf("moq")).value = 12.5;
    });
    const read = readFillFile(await readWorkbook(bytes));
    expect(read.rows[0]!.values.moq).toBe("12.5");
    expect(read.rows[0]!.id).toBe(a!.id);
  });
});
