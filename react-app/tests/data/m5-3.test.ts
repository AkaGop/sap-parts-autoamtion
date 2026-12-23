/**
 * M5.3: SAP results back - drop the results file of create_in_sap.vbs or type the number by hand (decisions 65, 76
 * and 77). Rows are matched to parts by the App ID in the file.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { RESULT_HEADERS } from "../../src/domain/sap-request";
import { checkMatnr, processedAt, readResults } from "../../src/domain/sap-results";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { ensureSeeded } from "../../src/seed/load-seed";
import type { DataService } from "../../src/services/data-service";
import { exportForSap } from "../../src/services/sap-export-service";
import {
  applyResults,
  enterSapNumber,
  markNotCreated,
  previewResults,
} from "../../src/services/sap-results-service";
import { createLocalDataService } from "../../src/services/service-factory";
import { resultLine, resultsFile } from "../sample/results-file";
import { readyParts, sampleSeed } from "../sample/sample-db";

const root = resolve(import.meta.dirname, "../..");
const seed = sampleSeed();
const templateBytes = readFileSync(resolve(root, "../samples/reference/SP_input_template.xlsx"));
const today = new Date(2026, 11, 3, 12);
const all = () => true;
const user = { user: "kelly@x.invalid", can: all, now: today };
let ds: DataService;
let ids: string[];

beforeEach(async () => {
  ds = createLocalDataService(new MemoryDriver(), { now: () => today, user: () => "kelly@x.invalid" });
  await ensureSeeded(ds, async () => structuredClone(seed));
  const parts = await readyParts(ds, "P50");
  const res = await exportForSap(ds, {
    system: "P50",
    partIds: parts.map((p) => p.id),
    ...user,
  });
  ids = res.parts.map((p) => p.id);
});

const part = async (id: string) => (await ds.repo("parts").get(id))!;

/** Both parts created: the first one completely, the second one with a problem. */
const allCreated = () =>
  resultsFile(
    resultLine({
      id: ids[0]!,
      matnr: "6023001",
      main: "OK",
      nw: "OK",
      unv: "OK",
      status: "OK",
      time: "2026-12-03 12:15",
    }),
    resultLine({
      id: ids[1]!,
      matnr: "6023002",
      main: "OK",
      nw: "OK",
      unv: "OK",
      status: "PARTIAL",
      message: "PO TEXT MISSING (DE)",
    }),
  );

describe("result rules", () => {
  it("checks SAP numbers and the processed time", () => {
    expect(checkMatnr("6023001")).toBe("");
    expect(checkMatnr(" ")).toMatch(/Enter/);
    expect(checkMatnr("60-23")).toMatch(/not an SAP material number/);
    expect(processedAt("2026-12-03 09:15")).toBe(new Date(2026, 11, 3, 9, 15).toISOString());
    expect(processedAt("yesterday")).toBe("");
  });

  it("maps the status of the script per row", () => {
    const row = (id: string, matnr: string, status: string, message = "") =>
      RESULT_HEADERS.map(
        (h) =>
          ({ "App ID": id, "SAP Material No": matnr, Status: status, Message: message })[h as string] ?? "",
      );
    const parts = ["A", "B", "C", "D", "E", "F"].map((id) => ({ id, status: "in_handover" }));
    const res = readResults(
      [
        [...RESULT_HEADERS],
        row("A", "6000001", "OK"),
        row("B", "6000002", "PARTIAL", "PO TEXT MISSING"),
        row("C", "", "ERROR", "boom"),
        row("D", "", ""),
        row("E", "6000005", ""),
        row("F", "60-5", "OK"),
        row("X", "6000006", "OK"),
        row("", "6000007", "OK"),
      ],
      parts,
    );
    expect(res.problem).toBe("");
    expect(res.rows.map((r) => [r.part_id, r.outcome, r.matnr])).toEqual([
      ["A", "created", "6000001"],
      ["B", "created", "6000002"],
      ["C", "failed", ""],
      ["D", "open", ""],
      ["E", "created", "6000005"],
      ["F", "changed", "60-5"],
      [null, "extra", "6000006"],
      [null, "extra", "6000007"],
    ]);
    expect(res.rows[4]!.note).toMatch(/without a status/);
    expect(res.rows[5]!.note).toMatch(/not an SAP material number/);
  });

  it("a file without a needed column is refused, one without Seconds (older script) is not", () => {
    const without = (h: string) => [RESULT_HEADERS.filter((x) => x !== h)];
    expect(readResults(without("App ID"), []).problem).toMatch(/columns missing: App ID/);
    expect(readResults(without("Status"), []).problem).toMatch(/columns missing: Status/);
    expect(readResults(without("Seconds"), []).problem).toBe("");
  });
});

describe("drop the results file", () => {
  it("all created (OK and PARTIAL with a number): parts are Created, locked and learned", async () => {
    const pre = await previewResults(ds, allCreated());
    expect(pre.problem).toBe("");
    expect(pre.rows.map((r) => r.outcome)).toEqual(["created", "created"]);
    const res = await applyResults(ds, allCreated(), {
      ...user,
      fileName: "SAP_results_2026-12-03_1200_P50.txt",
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
      sap_created_at: new Date(2026, 11, 3, 12, 15).toISOString(),
    });
    expect((await part(ids[1]!)).sap_message).toMatch(/PO TEXT MISSING/);
    const learned = await ds.repo("glossary").all({ source: "learned" } as never);
    expect(learned.find((g) => g.sap_matnr === "6023001")?.de).toBe(a.desc_de);
    expect(await ds.repo("masterList").count({ sap_matnr: "6023001" } as never)).toBe(1);
    // a second import changes nothing; the preview says the parts are done
    const pre2 = await previewResults(ds, allCreated());
    expect(pre2.rows.map((r) => r.current)).toEqual(["created", "created"]);
    expect(pre2.rows[0]!.name).toBe(a.desc_en);
    const again = await applyResults(ds, allCreated(), user);
    expect(again.created).toEqual([]);
    expect(again.unchanged).toEqual(ids);
  });

  it("partial: one created, one failed back to Ready for SAP with the message", async () => {
    const file = resultsFile(
      resultLine({ id: ids[0]!, matnr: "6023001", main: "OK", nw: "OK", unv: "OK", status: "OK" }),
      resultLine({
        id: ids[1]!,
        main: "ERROR",
        status: "ERROR",
        message: "basic data: material group 3602 not allowed",
      }),
    );
    const res = await applyResults(ds, file, user);
    expect(res.created).toEqual([ids[0]]);
    expect(res.failed).toEqual([ids[1]]);
    const b = await part(ids[1]!);
    expect(b.status).toBe("ready_for_sap");
    expect(b.sap_message).toMatch(/material group 3602 not allowed/);
    const audit = await ds.repo("audit").all({ record_id: ids[1] } as never);
    expect(audit.some((x) => /Sent to SAP -> Ready for SAP/.test(x.summary ?? ""))).toBe(true);
  });

  it("already in SAP and not processed rows", async () => {
    const file = resultsFile(
      resultLine({
        id: ids[0]!,
        status: "DUPLICATE",
        message: "Already in SAP: 6011111 (same Mfr Part Number)",
      }),
      resultLine({ id: ids[1]!, status: "" }),
    );
    const res = await applyResults(ds, file, user);
    expect(res.failed).toEqual([ids[0]]);
    expect((await part(ids[0]!)).sap_message).toMatch(/Already in SAP: 6011111/);
    expect((await part(ids[1]!)).status).toBe("in_handover");
  });

  it("wrong file: an Excel, any text, no matching row - nothing changes", async () => {
    const excel = new Uint8Array(templateBytes);
    expect((await previewResults(ds, excel)).problem).toMatch(
      /cannot be read.*results file of the SAP script/,
    );
    expect((await previewResults(ds, new TextEncoder().encode("hello"))).problem).toMatch(/cannot be read/);
    const other = resultsFile(resultLine({ id: "someone-else", matnr: "6023001", status: "OK" }));
    expect((await previewResults(ds, other)).problem).toMatch(/No row of this file matches/);
    await expect(applyResults(ds, excel, user)).rejects.toThrow(/cannot be read/);
    await expect(applyResults(ds, other, user)).rejects.toThrow(/No row/);
    expect((await part(ids[0]!)).status).toBe("in_handover");
  });

  it("row order does not matter, a row without a matching part is not taken", async () => {
    const file = resultsFile(
      resultLine({ id: "someone-else", desc: "Other part", matnr: "6023009", status: "OK" }),
      resultLine({ id: ids[1]!, matnr: "6023002", main: "OK", status: "OK" }),
    );
    const pre = await previewResults(ds, file);
    expect(pre.rows.map((r) => r.outcome)).toEqual(["extra", "created"]);
    expect(pre.rows[0]!.note).toMatch(/not waiting for SAP/);
    const res = await applyResults(ds, file, user);
    expect(res.created).toEqual([ids[1]]);
    expect(res.notTaken.map((r) => r.name)).toEqual(["Other part"]);
    expect((await part(ids[0]!)).status).toBe("in_handover");
  });

  it("needs the right to import", async () => {
    await expect(applyResults(ds, allCreated(), { ...user, can: () => false })).rejects.toThrow(
      /cannot import/,
    );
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
    const c48 = (await readyParts(ds, "C48"))[0]!;
    expect((await enterSapNumber(ds, c48.id, "6023007", user)).status).toBe("created");
  });

  it("marks a part as not created with a reason", async () => {
    await expect(markNotCreated(ds, ids[1]!, " ", user)).rejects.toThrow(/Write why/);
    const p = await markNotCreated(ds, ids[1]!, "Supplier not in SAP", user);
    expect(p).toMatchObject({ status: "ready_for_sap", sap_message: "Supplier not in SAP" });
  });
});
