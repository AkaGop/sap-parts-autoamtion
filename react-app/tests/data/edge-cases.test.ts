/** M13.3: use cases with records that hold only what they must, with refused input and without rights. */
import ExcelJS from "exceljs";
import { beforeEach, describe, expect, it } from "vitest";
import type { RecordOf } from "../../src/domain/types";
import { ValidationError } from "../../src/repositories/errors";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { ensureSeeded } from "../../src/seed/load-seed";
import { toBase64 } from "../../src/services/base64";
import { buildBackup, countOf, parseBackup } from "../../src/services/backup-service";
import type { DataService } from "../../src/services/data-service";
import { buildDuplicateSource, partDuplicates } from "../../src/services/duplicate-service";
import { loadExcel, readWorkbook } from "../../src/services/excel-read";
import {
  addToMasterList,
  buildMasterWorkbook,
  listMaster,
  updatePeopleFields,
} from "../../src/services/masterlist-service";
import { nameOf } from "../../src/services/part-name";
import {
  archiveQuote,
  draftParts,
  locateLines,
  partsOfLines,
  quoteFile,
  quoteLineIndex,
  quoteLines,
  readQuoteFile,
  ssqAsMoq,
  takeQuotes,
  tidyDoc,
  type ReadFile,
} from "../../src/services/quote-service";
import { exportForSap, logonEntry, sentFile } from "../../src/services/sap-export-service";
import {
  applyResults,
  enterSapNumber,
  markNotCreated,
  previewResults,
  takeSapFiles,
} from "../../src/services/sap-results-service";
import { createLocalDataService } from "../../src/services/service-factory";
import { resultLine, resultsFile } from "../sample/results-file";
import { startData } from "../sample/sample-db";

const now = new Date("2026-12-23T11:00:00Z");
const all = () => true;
const none = () => false;
const me = { user: "kelly@x.invalid", can: all, now };
const bytes = (s: string) => new TextEncoder().encode(s);
let ds: DataService;

/** A part with nothing but what a part must have. */
const bare = (extra: object = {}): Promise<RecordOf<"parts">> =>
  ds.repo("parts").create({
    status: "to_fill",
    plant: "0230",
    sap_system: "P50",
    de_state: "empty",
    ...extra,
  } as never);
const sent = { exported_by: "kelly@x.invalid", exported_at: now.toISOString() };
/** What the person is told. */
const refused = async (p: Promise<unknown>) => {
  const e = await p.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(ValidationError);
  return (e as ValidationError).issues.map((i) => i.message).join(" ");
};

beforeEach(() => {
  ds = createLocalDataService(new MemoryDriver(), { now: () => now, user: () => "kelly@x.invalid" });
});

describe("master list", () => {
  it("says why a part is not written", async () => {
    const p = await bare();
    expect(await addToMasterList(ds, p, me)).toContain("no SAP number");
    expect(
      await addToMasterList(ds, { ...p, sap_matnr: "6000001", sap_system: null } as never, me),
    ).toContain("system ? is not");
    expect(await addToMasterList(ds, { ...p, sap_matnr: "6000001", sap_system: "C48" }, me)).toContain(
      "system C48 is not",
    );
  });

  it("takes a part without optional values, once", async () => {
    const p = { ...(await bare()), sap_matnr: "6000001", sap_system: "P50" } as RecordOf<"parts">;
    expect(await addToMasterList(ds, p, me)).toContain("added (item 1)");
    expect(await addToMasterList(ds, p, me)).toContain("already in the master list (item 1)");
    const supplier = { supplier_no: "42", name: "Festo" };
    await ds.repo("suppliers").create(supplier as never);
    expect(await addToMasterList(ds, { ...p, sap_matnr: "6000002", manufacturer_no: "42" }, me)).toContain(
      "item 2",
    );
    const [row] = await listMaster(ds);
    await updatePeopleFields(ds, row!, { mnt_engineer: " ", sap_matnr: "1" } as never, all).catch(() => null);
    expect((await listMaster(ds)).map((r) => r.sap_matnr)).toEqual(["6000001", "6000002"]);
    const wb = await loadExcel(await buildMasterWorkbook(await listMaster(ds)));
    expect(wb.worksheets[0]!.rowCount).toBe(3);
  });

  it("a save that fails is a note, never an error: the part is created in SAP already", async () => {
    const p = { ...(await bare()), sap_matnr: "6000001", sap_system: "P50" } as RecordOf<"parts">;
    const broken = {
      ...ds,
      repo: () => {
        throw new Error("offline");
      },
    } as unknown as DataService;
    expect(await addToMasterList(broken, p, me)).toContain("could not write");
  });
});

describe("text file for SAP", () => {
  it("is refused with every reason", async () => {
    const make = (partIds: string[], can: () => boolean = all) =>
      refused(exportForSap(ds, { system: "P50", partIds, ...me, can }));
    expect(await make([], none)).toMatch(/do not have the right.*Choose at least one part/);
    expect(await make(["gone"])).toMatch(/not found.*No SAP profile/);
    const p = await bare({ status: "ready_for_sap", sap_system: "P50" });
    expect(await make([p.id])).toMatch(/does not pass the checks any more/);
    const [a, b] = [
      await ds.repo("sapProfiles").create({ name: "A", plant: "0230", values: {} } as never),
      await ds.repo("sapProfiles").create({ name: "B", plant: "0230", values: {} } as never),
    ];
    const two = [
      await bare({ status: "ready_for_sap", sap_system: "P50", sap_profile_id: a.id }),
      await bare({ status: "ready_for_sap", sap_system: "P50", sap_profile_id: b.id }),
    ];
    expect(await make(two.map((x) => x.id))).toContain("different SAP profiles");
  });

  it("the SAP Logon entry: profile, else the known name, else the system", () => {
    expect(logonEntry({ sap_logon_c48: " MY_C48 " }, "C48")).toBe("MY_C48");
    expect(logonEntry({}, "P50")).toContain("P50");
    expect(logonEntry({}, "X99")).toBe("X99");
  });

  it("the sent file is gone: said, not an empty download", async () => {
    await expect(sentFile(ds, {})).rejects.toThrow(/not kept/);
    const h = await ds
      .repo("handovers")
      .create({ ...sent, file_name: "a.txt", sap_system: "P50", part_ids: ["x"] } as never);
    await expect(sentFile(ds, { handover_batch_id: h.id })).rejects.toThrow(/not kept/);
    await ds.repo("handovers").update(h.id, { content: toBase64(bytes("x")) }, 1);
    expect((await sentFile(ds, { handover_batch_id: h.id })).name).toBe("a.txt");
  });
});

describe("results from SAP", () => {
  it("files that are no results files are refused, nothing is changed", async () => {
    expect((await previewResults(ds, new Uint8Array(16 * 1024 * 1024))).problem).toContain(
      "larger than 15 MB",
    );
    expect((await previewResults(ds, bytes("hello"))).problem).toContain("cannot be read");
    expect((await previewResults(ds, bytes("SAP-PARTS-RESULTS\t9"))).problem).toContain("format 9");
    const out = await takeSapFiles(ds, [{ name: "x.txt", bytes: bytes("hello") }], me);
    expect(out.problems[0]!.name).toBe("x.txt");
  });

  const log = (file: string, ...lines: string[]) =>
    bytes(
      [`Request file: C:\\x\\${file}  (script version 1)`, ...lines]
        .map((l) => `23.12.2026 11:00:00  ${l}`)
        .join("\r\n"),
    );

  it("a log is kept with its run; without the right or a run it is not", async () => {
    const p = await bare({ status: "in_handover", desc_en: "Valve", mfr_part_no: "X-1" });
    const twin = await bare({ status: "in_handover", desc_en: "Pump", mfr_part_no: "X-1" });
    const run = await ds.repo("handovers").create({
      file_name: "SAP_request_1.txt",
      ...sent,
      sap_system: "C48",
      part_ids: [p.id, twin.id],
    } as never);
    const file = {
      name: "SAP_log_1.txt",
      bytes: log(
        "SAP_request_1 (1).txt",
        "Part: Valve  (X-1)",
        "searched 'X-1': 2 hits",
        "Part: Tube  (X-1)",
      ),
    };
    expect((await takeSapFiles(ds, [file], { ...me, can: none })).logs).toEqual([]);
    expect((await takeSapFiles(ds, [file], me)).logs).toEqual([run.id]);
    const info = (await ds.repo("handovers").get(run.id))!.log_info as { parts: object; stopped: string };
    expect(Object.keys(info.parts)).toEqual([p.id]);
    expect(info.stopped).toBe("?");
    const other = await takeSapFiles(ds, [{ name: "other.txt", bytes: log("SAP_request_2.txt") }], me);
    expect(other.problems[0]!.problem).toContain("belongs to no text file");
  });

  it("the same part, taken again and with a second number", async () => {
    const p = await bare({ status: "in_handover", sap_system: "C48" });
    const take = (matnr: string, status = "OK") =>
      applyResults(ds, resultsFile(resultLine({ id: p.id, matnr, status, time: "?" })), me);
    expect(await refused(applyResults(ds, bytes("x"), { ...me, can: none }))).toContain("cannot import");
    expect(await refused(applyResults(ds, bytes("x"), me))).toContain("cannot be read");
    expect((await take("6000001")).created).toEqual([p.id]);
    expect(await take("6000001")).toMatchObject({ created: [], unchanged: [p.id], notTaken: [] });
    const other = await take("6000002");
    expect(other.notTaken.length + other.unchanged.length).toBeGreaterThan(0);
    expect((await ds.repo("parts").get(p.id))!.sap_matnr).toBe("6000001"); // never overwritten
  });

  it("a part that failed keeps the reason; without one it still says something", async () => {
    const p = await bare({ status: "in_handover", sap_system: "C48" });
    const out = await applyResults(ds, resultsFile(resultLine({ id: p.id, status: "ERROR" })), me);
    expect(out.failed).toEqual([p.id]);
    expect((await ds.repo("parts").get(p.id))!.status).toBe("ready_for_sap");
  });

  it("by hand: every reason why not", async () => {
    const number = (id: string, no: string, can: () => boolean = all) =>
      refused(enterSapNumber(ds, id, no, { ...me, can }));
    expect(await number("gone", "abc", none)).toMatch(/cannot enter SAP numbers.*not found/);
    const p = await bare({ desc_en: "Valve" });
    expect(await number(p.id, "6000001")).toContain('"Valve" is not waiting for SAP');
    expect(await refused(markNotCreated(ds, p.id, " ", { can: none }))).toMatch(
      /cannot enter SAP results.*Write why.*not waiting/,
    );
    const waiting = await bare({ status: "in_handover" });
    const back = await markNotCreated(ds, waiting.id, " Plant missing ", { can: all });
    expect(back).toMatchObject({ status: "ready_for_sap", sap_message: "Plant missing" });
  });
});

describe("quotes", () => {
  const quote = (extra: object = {}) =>
    ds.repo("quotes").create({ file_name: "a.pdf", kind: "pdf", ...extra } as never);
  const line = (quote_id: string, extra: object = {}) =>
    ds.repo("quoteLines").create({ quote_id, check: "OK", ...extra } as never);

  it("files that cannot be read are refused with the reason", async () => {
    const read = (name: string, b: Uint8Array) =>
      refused(readQuoteFile({ name, bytes: b }, { pdfjs: {} as never, today: now }));
    expect(await read("a.docx", bytes("x"))).toContain("Only PDF quotes");
    expect(await read("a.pdf", bytes(""))).toContain("empty");
    expect(await read("a.pdf", new Uint8Array(15 * 1024 * 1024 + 1))).toContain("max. 15 MB");
    expect(await read("a.pdf", bytes("x"))).toContain("damaged or password protected");
    expect(await read("a.xlsx", bytes("x"))).toContain("cannot be opened");
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet("Other").addRow(["a"]);
    expect(await read("a.xlsx", new Uint8Array((await wb.xlsx.writeBuffer()) as ArrayBuffer))).toContain(
      "not an AT&S spare part list",
    );
  });

  it("SSQ is taken where the MOQ is missing, also without an MOQ column", () => {
    const sheet = "Spare Parts List";
    const out = (rows: unknown[][]) => ssqAsMoq({ [sheet]: rows } as never)[sheet];
    expect(ssqAsMoq({})).toEqual({});
    expect(out([["Part"], ["a"]])).toEqual([["Part"], ["a"]]);
    expect(
      out([
        ["Part", "SSQ"],
        ["a", 4],
        ["b", ""],
      ]),
    ).toEqual([
      ["Part", "SSQ", "MOQ"],
      ["a", 4, 4],
      ["b", ""],
    ]);
    expect(
      out([
        ["MOQ", "SSQ"],
        [2, 4],
        [null, 5],
      ]),
    ).toEqual([
      ["MOQ", "SSQ"],
      [2, 4],
      [5, 5],
    ]);
  });

  it("units and descriptions are tidied; German text and an unknown unit stay", () => {
    const doc = tidyDoc({
      lines: [
        { description: "BALL VALVE DN25", unit: "pc" },
        { description: "unterer RAHMEN", unit: "", notes: ["description is German"] },
        { description: "x", unit: "roll" },
      ],
    });
    expect(doc.lines.map((l) => l.unit)).toEqual(["PCS", "", "ROLL"]);
    expect(doc.lines[1]!.description).toBe("unterer RAHMEN");
  });

  it("a line that is not found in the PDF has no place", () => {
    const pages = [
      { page: 1, width: 100, height: 100, words: [{ text: "ABC-123", x0: 1, x1: 2, top: 5, bottom: 6 }] },
    ];
    const ln = (supplier_part_no: string) => ({
      supplier_part_no,
      manufacturer_part_no: "",
      description: "",
    });
    const [hit, gone] = locateLines([ln("ABC-123"), ln("ZZZ-999")] as never, pages as never);
    expect(hit).toMatchObject({ page: 1, top: 5 });
    expect(gone).toBeNull();
  });

  it("the same file again gives the same quotes; the one with parts is chosen", async () => {
    const content = toBase64(bytes("pdf"));
    const [, used] = [await quote({ content }), await quote({ content })];
    await line(used.id, { part_id: "p" });
    const read = {
      name: "a.pdf",
      kind: "pdf",
      mime: "application/pdf",
      bytes: bytes("pdf"),
      quotes: [{ doc: { doc_no: "", supplier: "", lines: [], notes: [] }, head: {}, areas: [] }],
    } as unknown as ReadFile;
    const r = await takeQuotes(ds, read, all, now);
    expect(r).toMatchObject({ again: true, quotes: [{ id: used.id }] });
  });

  it("lines without numbers, an old finding, and the search text", async () => {
    const q = await quote();
    const p = await bare({ mfr_part_no: "X-1" });
    const a = await line(q.id, { part_id: p.id });
    const b = await line(q.id, { supplier_part_no: "x-1", check: "CHECK", pos: "2" });
    const c = await line(q.id, {
      check: "CHECK",
      issues: [{ code: "japanese", text: "old" }],
      notes: ["model number contains Japanese characters"],
    });
    const lines = await quoteLines(ds, q.id);
    expect(lines[0]!.id).toBe(b.id); // lines without a position come last
    expect(lines.find((l) => l.id === c.id)).toMatchObject({ issues: [], notes: [], check: "OK" });
    expect([...(await partsOfLines(ds, lines)).keys()].sort()).toEqual([a.id, b.id].sort());
    expect((await quoteLineIndex(ds)).get(q.id)).toMatchObject({ created: 1, toCheck: 1 });
  });

  it("a deleted quote or a missing file is said", async () => {
    const q = await quote();
    await expect(quoteFile(ds, q.id)).rejects.toThrow("File not found");
    await expect(quoteFile(ds, "gone")).rejects.toThrow("File not found");
    const kept = await quote({ content: toBase64(bytes("x")) });
    expect((await quoteFile(ds, kept.id)).mime).toBe("application/octet-stream");
    const done = await archiveQuote(ds, q, me);
    expect(done.archived_at).toBeTruthy();
    expect((await archiveQuote(ds, q, me)).version).toBe(done.version); // twice is once
    await ds.repo("quotes").remove(q.id, done.version);
    expect(await refused(archiveQuote(ds, q, me))).toContain("deleted in the meantime");
  });

  it("parts from lines: refused with the reason; works without any reference data", async () => {
    const q = await quote();
    const l = await line(q.id, { description: "Valve", mfr_part_no: "X-1", unit: "PCS" });
    const draft = (ids: string[], sapSystem = "P50", can: () => boolean = all, id = q.id) =>
      draftParts(ds, id, ids, { ...me, can, sapSystem });
    expect(await refused(draft([l.id], "P50", none))).toContain("do not have the right");
    expect(await refused(draft([l.id], "X"))).toContain("C48 or P50");
    expect(await refused(draft([]))).toContain("Tick the lines first");
    expect(await refused(draft([l.id], "P50", all, "gone"))).toContain("not there any more");
    const { drafts } = await draft([l.id]);
    expect(drafts[0]!.data).toMatchObject({ plant: "0230", sap_profile_id: null, desc_de: null });
  });
});

describe("Excel values", () => {
  it("formulas, formatted text, links, dates and errors become plain values", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("S");
    ws.getRow(2).values = [
      { formula: "1+1", result: 2 },
      { richText: [{ text: "a" }, { text: "b" }] },
      { text: "site", hyperlink: "https://example.invalid" },
      new Date("2026-12-23T00:00:00Z"),
      { error: "#N/A" } as never,
      true,
    ];
    const rows = (await readWorkbook((await wb.xlsx.writeBuffer()) as ArrayBuffer)).S!;
    expect(rows[1]).toEqual([2, "ab", "site", "2026-12-23", null, true]);
    expect(rows[0]).toEqual([]);
  });
});

describe("duplicates from the master list", () => {
  it("rows without a number or a description still count", async () => {
    const p = await bare({ mfr_part_no: "AB-123456" });
    const gone = await bare({ mfr_part_no: "AB-123456", status: "cancelled" });
    const master = [
      { id: "m1", item_no: 7, mfr_part_no: "AB-123456" },
      { id: "m2", mfr_part_no: "zz", supplier_description: "Valve", standard_designation: "Valve" },
    ];
    const src = buildDuplicateSource([p, gone], master as never, {
      partNo: "WARN",
      description: "WARN",
      similarDescription: "WARN",
      words: 2,
    });
    expect(src.materials.map((m) => m.matnr)).toEqual(["Master list 7", "Master list m2", p.id]);
    const hits = partDuplicates(src, p.id, { mfr_part_no: "AB-123456" });
    expect(JSON.stringify(hits)).toContain("Master list 7");
    expect(JSON.stringify(hits)).not.toContain(p.id);
  });

  it("the name of a part never is its internal id", async () => {
    expect(nameOf(await bare())).toBe("New part");
    expect(nameOf(await bare({ mfr_part_no: "X-1" }))).toBe("X-1");
  });
});

describe("backup file", () => {
  it("every fault is named", async () => {
    await ensureSeeded(ds, async () => startData());
    const good = await buildBackup(ds, "me", now);
    expect(countOf(good).classes).toBeGreaterThan(0);
    const issues = (change: (b: Record<string, unknown>) => void) => {
      const b = structuredClone(good) as unknown as Record<string, unknown>;
      change(b);
      const r = parseBackup(JSON.stringify(b));
      return r.ok ? "" : r.issues.join(" ");
    };
    expect(parseBackup("[").ok).toBe(false);
    expect(parseBackup("null").ok).toBe(false);
    expect(issues(() => undefined)).toBe("");
    expect(issues((b) => (b.created_at = "yesterday"))).not.toBe("");
    expect(issues((b) => ((b.entities as Record<string, unknown>).parts = "x"))).not.toBe("");
    expect(issues((b) => ((b.entities as Record<string, unknown>).parts = [{ version: 1 }]))).toContain(
      "id is missing",
    );
  });
});
