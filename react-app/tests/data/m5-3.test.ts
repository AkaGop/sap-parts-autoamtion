/**
 * M5.3: SAP results back - import the file the Python tool filled (written by the real Workbook.write, see
 * tools/python-parity/gen_sap_results.py) or type the number by hand (decisions 65 and 76). Rows are matched to
 * parts by Description EN + Mfr part number - no hand-over number.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import ExcelJS from "exceljs";
import { beforeEach, describe, expect, it } from "vitest";
import { checkMatnr, processedAt, readResults } from "../../src/domain/sap-results";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { ensureSeeded } from "../../src/seed/load-seed";
import type { SeedFile } from "../../src/seed/seed-format";
import type { DataService } from "../../src/services/data-service";
import { exportCandidates, exportForSap } from "../../src/services/sap-export-service";
import {
  applyResults,
  enterSapNumber,
  markNotCreated,
  previewResults,
} from "../../src/services/sap-results-service";
import { loadExcel } from "../../src/services/excel-read";
import { createLocalDataService } from "../../src/services/service-factory";

const root = resolve(import.meta.dirname, "../..");
const seed = JSON.parse(readFileSync(resolve(root, "public/seed/seed.json"), "utf8")) as SeedFile;
const templateBytes = readFileSync(resolve(root, "../samples/reference/SP_input_template.xlsx"));
const fx = (n: string) => new Uint8Array(readFileSync(resolve(root, "tests/fixtures/export", n)));
const today = new Date(2026, 11, 3, 12);
const all = () => true;
const user = { user: "kelly@x.invalid", can: all, now: today };
let ds: DataService;
let ids: string[];

beforeEach(async () => {
  ds = createLocalDataService(new MemoryDriver(), { now: () => today, user: () => "kelly@x.invalid" });
  await ensureSeeded(ds, async () => structuredClone(seed));
  const { parts } = await exportCandidates(ds, "P50");
  const res = await exportForSap(ds, {
    system: "P50",
    partIds: parts.map((p) => p.id),
    ...user,
    template: async () => new Uint8Array(templateBytes),
  });
  ids = res.parts.map((p) => p.id);
});

const part = async (id: string) => (await ds.repo("parts").get(id))!;

async function edit(bytes: Uint8Array, fn: (ws: ExcelJS.Worksheet, wb: ExcelJS.Workbook) => void) {
  const wb = await loadExcel(bytes);
  fn(wb.getWorksheet("Parts")!, wb);
  return new Uint8Array((await wb.xlsx.writeBuffer()) as ArrayBuffer);
}

describe("result rules", () => {
  it("checks SAP numbers and the processed time", () => {
    expect(checkMatnr("6023001")).toBe("");
    expect(checkMatnr(" ")).toMatch(/Enter/);
    expect(checkMatnr("60-23")).toMatch(/not an SAP material number/);
    expect(processedAt("2026-12-03 09:15")).toBe(new Date(2026, 11, 3, 9, 15).toISOString());
    expect(processedAt("yesterday")).toBe("");
  });

  it("maps the Python status per row", () => {
    const head = [
      "Description EN (max 40)",
      "Mfr Part Number",
      "SAP Material No",
      "Main record",
      "Val. type NEW",
      "Val. type UNV",
      "Status",
      "Message",
      "Processed at",
    ];
    const parts = new Map(
      ["A", "B", "C", "D", "E"].map((x) => [
        x,
        { id: x, status: "in_handover", desc_en: `Part ${x}`, mfr_part_no: x },
      ]),
    );
    const res = readResults(
      {
        Parts: [
          head,
          ["Part A", "A", 6000001, "OK", "OK", "OK", "OK", "", ""],
          ["Part B", "B", "6000002", "OK", "", "", "PARTIAL", "PO TEXT MISSING", ""],
          ["Part C", "C", null, null, null, null, "ERROR", "boom", ""],
          ["Part D", "D", null, null, null, null, "DRYRUN", "Dry run OK", ""],
          ["Part E", "E", "6000005", null, null, null, null, null, null],
          ["Extra", "X", null, null, null, null, null, null, null],
        ],
      },
      [...parts.values()],
    );
    expect(res.problem).toBe("");
    expect(res.rows.map((r) => [r.part_id, r.outcome, r.matnr])).toEqual([
      ["A", "created", "6000001"],
      ["B", "created", "6000002"],
      ["C", "failed", ""],
      ["D", "open", ""],
      ["E", "created", "6000005"],
      [null, "extra", ""],
    ]);
    expect(res.rows[4]!.note).toMatch(/without a status/);
  });

  it("matches without case and extra spaces, prefers the waiting part, refuses two waiting twins", () => {
    const head = [
      "Description EN (max 40)",
      "Mfr Part Number",
      "SAP Material No",
      "Main record",
      "Val. type NEW",
      "Val. type UNV",
      "Status",
      "Message",
      "Processed at",
    ];
    const row = ["  gear MOTOR ", "ab-1", "6000001", "OK", "OK", "OK", "OK", "", ""];
    const one = readResults({ Parts: [head, row] }, [
      { id: "old", status: "created", desc_en: "Gear motor", mfr_part_no: "AB-1" },
      { id: "new", status: "in_handover", desc_en: "Gear motor", mfr_part_no: "AB-1" },
    ]);
    expect(one.rows[0]).toMatchObject({ part_id: "new", outcome: "created" });
    const twins = readResults({ Parts: [head, row] }, [
      { id: "a", status: "in_handover", desc_en: "Gear motor", mfr_part_no: "AB-1" },
      { id: "b", status: "in_handover", desc_en: "Gear motor", mfr_part_no: "AB-1" },
    ]);
    expect(twins.rows[0]).toMatchObject({ part_id: null, outcome: "changed" });
    expect(twins.rows[0]!.note).toMatch(/2 parts sent to SAP .* by hand/);
  });
});

describe("import the filled file", () => {
  it("all created (OK and PARTIAL with a number): parts are Created, locked and learned", async () => {
    const pre = await previewResults(ds, fx("SP_input_results_all.xlsx"));
    expect(pre.problem).toBe("");
    expect(pre.rows.map((r) => r.outcome)).toEqual(["created", "created"]);
    const res = await applyResults(ds, fx("SP_input_results_all.xlsx"), {
      ...user,
      fileName: "SP_input_results_all.xlsx",
    });
    expect(res.created).toEqual(ids);
    const a = await part(ids[0]!);
    expect(a).toMatchObject({
      status: "created",
      sap_matnr: "6023001",
      sap_main: "ok",
      sap_new: "ok",
      sap_unv: "ok",
      sap_created_by: "kelly@x.invalid",
      sap_created_at: new Date(2026, 11, 3, 9, 15).toISOString(),
    });
    expect((await part(ids[1]!)).sap_message).toMatch(/PO TEXT MISSING/);
    const learned = await ds.repo("glossary").all({ source: "learned" } as never);
    expect(learned.find((g) => g.sap_matnr === "6023001")?.de).toBe(a.desc_de);
    expect(await ds.repo("masterList").count({ sap_matnr: "6023001" } as never)).toBe(1);
    // a second import changes nothing; the preview says the parts are done
    const pre2 = await previewResults(ds, fx("SP_input_results_all.xlsx"));
    expect(pre2.rows.map((r) => r.current)).toEqual(["created", "created"]);
    expect(pre2.rows[0]!.name).toBe(a.desc_en);
    const again = await applyResults(ds, fx("SP_input_results_all.xlsx"), user);
    expect(again.created).toEqual([]);
    expect(again.unchanged).toEqual(ids);
  });

  it("partial: one created, one failed back to Ready for SAP with the message", async () => {
    const res = await applyResults(ds, fx("SP_input_results_mixed.xlsx"), user);
    expect(res.created).toEqual([ids[0]]);
    expect(res.failed).toEqual([ids[1]]);
    const b = await part(ids[1]!);
    expect(b.status).toBe("ready_for_sap");
    expect(b.sap_message).toMatch(/material group 3602 not allowed/);
    const audit = await ds.repo("audit").all({ record_id: ids[1] } as never);
    expect(audit.some((x) => /Sent to SAP -> Ready for SAP/.test(x.summary ?? ""))).toBe(true);
  });

  it("already in SAP and not processed rows", async () => {
    const res = await applyResults(ds, fx("SP_input_results_dup.xlsx"), user);
    expect(res.failed).toEqual([ids[0]]);
    expect((await part(ids[0]!)).sap_message).toMatch(/Already in SAP: 6011111/);
    expect((await part(ids[1]!)).status).toBe("in_handover");
  });

  it("wrong file: template, not Excel, no sheet Parts, no matching row", async () => {
    expect((await previewResults(ds, new Uint8Array(templateBytes))).problem).toMatch(
      /No row of this file matches/,
    );
    expect((await previewResults(ds, new TextEncoder().encode("hello"))).problem).toMatch(/cannot be read/);
    const quote = await edit(fx("SP_input_results_all.xlsx"), (ws) => (ws.name = "Lines"));
    expect((await previewResults(ds, quote)).problem).toMatch(/no sheet Parts/);
    await expect(applyResults(ds, new Uint8Array(templateBytes), user)).rejects.toThrow(/No row/);
    expect((await part(ids[0]!)).status).toBe("in_handover");
  });

  it("any file works: row order does not matter, a row without a matching part is not taken", async () => {
    const changed = await edit(fx("SP_input_results_all.xlsx"), (ws) => {
      ws.getCell("I2").value = "OTHER-PART"; // Mfr Part Number of row 2
      ws.spliceRows(2, 0, []); // an empty row on top: the rows move down
    });
    const pre = await previewResults(ds, changed);
    expect(pre.rows.map((r) => r.outcome)).toEqual(["extra", "created"]);
    expect(pre.rows[0]!.note).toMatch(/No part sent to SAP/);
    const res = await applyResults(ds, changed, user);
    expect(res.created).toEqual([ids[1]]);
    expect((await part(ids[0]!)).status).toBe("in_handover");
  });

  it("needs the right to import", async () => {
    await expect(
      applyResults(ds, fx("SP_input_results_all.xlsx"), { ...user, can: () => false }),
    ).rejects.toThrow(/cannot import/);
  });
});

describe("by hand", () => {
  it("enters the SAP number, refuses a used or invalid number", async () => {
    const p = await enterSapNumber(ds, ids[0]!, " 6023005 ", user);
    expect(p).toMatchObject({ status: "created", sap_matnr: "6023005", sap_main: "ok" });
    await expect(enterSapNumber(ds, ids[1]!, "6023005", user)).rejects.toThrow(/already used by/);
    await expect(enterSapNumber(ds, ids[1]!, "abc", user)).rejects.toThrow(/not an SAP material number/);
    await expect(enterSapNumber(ds, ids[0]!, "6023006", user)).rejects.toThrow(/not waiting for SAP/);
    await expect(enterSapNumber(ds, ids[1]!, "6023006", { ...user, can: () => false })).rejects.toThrow(
      /cannot enter/,
    );
    // the message names the part, never its internal id
    await expect(enterSapNumber(ds, ids[1]!, "6023005", user)).rejects.toThrow(/used by "/);
    // also straight from the To export tab (MM01 done by hand from the copy view)
    const c48 = (await exportCandidates(ds, "C48")).parts[0]!;
    expect((await enterSapNumber(ds, c48.id, "6023007", user)).status).toBe("created");
  });

  it("marks a part as not created with a reason", async () => {
    await expect(markNotCreated(ds, ids[1]!, " ", user)).rejects.toThrow(/Write why/);
    const p = await markNotCreated(ds, ids[1]!, "Supplier not in SAP", user);
    expect(p).toMatchObject({ status: "ready_for_sap", sap_message: "Supplier not in SAP" });
  });
});
