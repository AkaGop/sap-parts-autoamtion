/**
 * M9.9 (decision 95): one file for results and log. The fixtures are the user's run of 2026-12-15 in C48 (user and
 * PC names changed, some log lines left out): 5 parts "OK", 4 with missing class values, 3 with a German PO text.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { explain, isLogText, parseSapLog } from "../../src/domain/sap-log";
import { needsCheck } from "../../src/domain/sap-monitor";
import { LOG_MAGIC } from "../../src/domain/sap-request";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { ensureSeeded } from "../../src/seed/load-seed";
import type { DataService } from "../../src/services/data-service";
import { loadMonitor, setRunArchived } from "../../src/services/sap-monitor-service";
import { requestFilesFor } from "../../src/services/sap-export-service";
import { takeSapFiles } from "../../src/services/sap-results-service";
import { createLocalDataService } from "../../src/services/service-factory";
import { sampleSeed } from "../sample/sample-db";

const dir = resolve(import.meta.dirname, "../fixtures/sap");
const RESULTS = "SAP_results_2026-12-15_1147_C48.txt";
const LOG = "SAP_log_2026-12-15_1148_C48.txt";
const resultsText = readFileSync(resolve(dir, RESULTS), "utf8");
const logText = readFileSync(resolve(dir, LOG), "utf8").replace(/\r?\n/g, "\r\n");
const script = readFileSync(
  resolve(import.meta.dirname, "../../public/sap-script/create_in_sap.vbs"),
  "ascii",
);
const now = new Date(2026, 11, 15, 11, 47);
const user = { user: "kelly@x.invalid", can: () => true, now };
const PARTS = [
  ["Support Bar", "320-A272-M04-122"],
  ["Side Guide", "320-A119-M04-118"],
  ["Pipe Collar", "320-A119-M04-128"],
  ["Pin Holder", "320-A248-M04-112"],
  ["Stainless Round Bar Pull(Female Screw)", "A-1042-C-6"],
];
let ds: DataService;
let ids: string[];

const utf8 = (s: string) => new TextEncoder().encode(s);
/** as the script writes SAP_log_....txt */
const utf16 = (s: string) => {
  const b = Buffer.from(`\uFEFF${s}`, "utf16le");
  return new Uint8Array(b);
};
/** the fixture with the ids of this test's parts */
const results = () => resultsText.replace(/SP-2026-000(\d\d)/g, (_, n: string) => ids[Number(n) - 22]!);
const oneFile = (log = logText) => utf8(`${results()}${LOG_MAGIC}\r\n${log}`);
const file = (name: string, bytes: Uint8Array) => ({ name, bytes });

beforeEach(async () => {
  ds = createLocalDataService(new MemoryDriver(), { now: () => now, user: () => user.user });
  await ensureSeeded(ds, async () => structuredClone(sampleSeed()));
  const set = ["id", "version", "created_at", "created_by", "modified_at", "modified_by"];
  const ready = (await ds.repo("parts").all({ status: "ready_for_sap" } as never))[0]!;
  const like = Object.fromEntries(Object.entries(ready).filter(([k]) => !set.includes(k)));
  ids = [];
  for (const [desc_en, mfr_part_no] of PARTS) {
    const p = await ds.repo("parts").create({ ...like, desc_en, mfr_part_no, sap_system: "C48" } as never);
    ids.push(p.id);
  }
  const sent = await requestFilesFor(ds, ids, user);
  expect(sent.files.map((f) => f.fileName)).toEqual(["SAP_request_2026-12-15_1147_C48.txt"]);
});

const run = async () => (await loadMonitor(ds)).runs[0]!;

describe("reading the log", () => {
  it("knows a log from a results file, also with an American date", () => {
    expect(isLogText(logText)).toBe(true);
    expect(isLogText(resultsText)).toBe(false);
    expect(isLogText("12/15/2026 11:48:15 AM  Request file: C:\\x\\SAP_request_1.txt")).toBe(true);
    expect(isLogText("hello")).toBe(false);
  });

  it("parts with SAP number, searches, seconds per step, and the German PO text", () => {
    const log = parseSapLog(logText);
    expect(log).toMatchObject({
      file: "SAP_request_2026-12-15_1147_C48.txt",
      seconds: 562.2,
      stopped: "",
      stoppedAt: "",
    });
    expect(log.parts.map((p) => [p.name, p.matnr, p.po?.k ?? ""])).toEqual([
      ["Support Bar", "6020431", "poGerman"],
      ["Side Guide", "6020432", ""],
      ["Pipe Collar", "6020433", "poGerman"],
      ["Pin Holder", "6020434", ""],
      ["Stainless Round Bar Pull(Female Screw)", "6020435", "poGerman"],
    ]);
    // the same search on two SAP fields is named once
    expect(log.parts[0]!.searches).toHaveLength(5);
    expect(log.parts[0]!.steps).toEqual({
      "duplicate check": 32.5,
      "main record": 47.4,
      NEW: 16.4,
      UNV: 16.1,
      "PO text check": 3.4,
    });
  });

  it("a run that stopped: the reason and the part; a log that just ends says so", () => {
    const cut = logText.slice(0, logText.indexOf("15.12.2026 11:51:21"));
    expect(parseSapLog(cut)).toMatchObject({ stopped: "?", stoppedAt: "Side Guide", seconds: null });
    const said = `${cut}15.12.2026 11:51:30  STOP: connection to SAP lost at part 2 of 5.\r\n15.12.2026 11:51:31  Whole run: 190.0 s (3.2 min)\r\n`;
    expect(parseSapLog(said)).toMatchObject({
      stopped: "connection to SAP lost at part 2 of 5.",
      stoppedAt: "Side Guide",
    });
    // started again and finished: not stopped any more
    expect(parseSapLog(said + logText).stopped).toBe("");
  });
});

describe("the message in simple words", () => {
  it("missing class values from both ways SAP says it", () => {
    const of = (i: number) => explain(resultsText.split("\r\n")[i + 2]!.split("\t")[8]);
    expect(of(0)).toEqual([
      {
        k: "classMissing",
        v: "Construction of connection, Connection type, Thread Ident. Letter / Type",
      },
      { k: "classEmpty", v: "Material, Material Group, Material Number" },
      { k: "valueKey" },
      { k: "price" },
      { k: "deNotRead" },
    ]);
    expect(of(2)[0]).toEqual({
      k: "classMissing",
      v: "Interior diameter, Total width of bearing, Outer diameter",
    });
    expect(of(4)[0]).toEqual({ k: "cut", v: "Product name (en) (30)" });
  });

  it("other messages keep their text; NEW already there is no problem", () => {
    expect(
      explain(
        "CHECK IN MM02: 2 row(s) of a table could not be reached | NEW was already in SAP, not changed",
      ),
    ).toEqual([{ k: "checkMm02", v: "2 row(s) of a table could not be reached" }, { k: "thereNew" }]);
    expect(explain("PO TEXT MISSING IN SAP (EN) - add it in MM02")[0]!.k).toBe("poMissing");
    expect(explain("2400001 similar: Cylinder")[0]!.k).toBe("similar");
    expect(explain("UNV: field locked")).toEqual([{ k: "other", v: "UNV: field locked" }]);
    expect(explain("")).toEqual([]);
  });
});

describe("files dropped on SAP Monitor", () => {
  it("one file with results and log: saved at once, three parts to check, searches and seconds kept", async () => {
    const r = await takeSapFiles(ds, [file(RESULTS, oneFile())], user);
    expect(r).toMatchObject({ failed: [], unchanged: [], notTaken: [], problems: [] });
    expect(r.created).toEqual(ids);
    const h = await run();
    expect(h).toMatchObject({ created: 5, waiting: 0, seconds: 562.2, toCheck: 3 });
    expect(
      h.rows.map((x) =>
        x.findings.map((f) => f.k).filter((k) => k !== "price" && k !== "valueKey" && k !== "classEmpty"),
      ),
    ).toEqual([
      ["poGerman", "classMissing", "deNotRead"],
      ["deNotRead"],
      ["poGerman", "classMissing", "deNotRead"],
      ["deNotRead"],
      ["poGerman", "cut", "deNotRead"],
    ]);
    expect(h.info!.parts[ids[0]!]!.searches[0]).toEqual(["320-A272-M04-122", 0]);
    expect((await ds.repo("parts").get(ids[0]!))!.sap_matnr).toBe("6020431");
  });

  it("the two files of an older script together, in any order, say the same", async () => {
    await takeSapFiles(ds, [file(LOG, utf16(logText)), file(RESULTS, utf8(results()))], user);
    expect(await run()).toMatchObject({ created: 5, seconds: 562.2, toCheck: 3 });
  });

  it("results first, the log later, the results once more: nothing counts twice, nothing is lost", async () => {
    await takeSapFiles(ds, [file(RESULTS, utf8(results()))], user);
    expect((await run()).rows.filter(needsCheck)).toHaveLength(2);
    const r = await takeSapFiles(ds, [file(LOG, utf16(logText))], user);
    expect(r).toMatchObject({ created: [], problems: [], logs: [expect.any(String)] });
    await takeSapFiles(ds, [file(RESULTS, utf8(results()))], user);
    expect(await run()).toMatchObject({ created: 5, seconds: 562.2, toCheck: 3 });
  });

  it("a wrong file and a log of another run say why", async () => {
    const other = logText.replace("SAP_request_2026-12-15_1147_C48", "SAP_request_2026-01-01_0000_C48");
    const r = await takeSapFiles(ds, [file("x.txt", utf8("hello")), file(LOG, utf16(other))], user);
    expect(r.problems.map((p) => p.name)).toEqual(["x.txt", LOG]);
    expect((await run()).waiting).toBe(5);
  });

  it("the script stopped: the parts done are saved, the rest waits, the reason is kept", async () => {
    const lines = results().split("\r\n");
    const log = logText.slice(0, logText.indexOf("15.12.2026 11:51:21"));
    const text = [...lines.slice(0, 3), LOG_MAGIC, log].join("\r\n");
    await takeSapFiles(ds, [file(RESULTS, utf8(text))], user);
    expect(await run()).toMatchObject({
      created: 1,
      waiting: 4,
      info: { stopped: "?", stoppedAt: "Side Guide" },
    });
  });
});

describe("archive a run", () => {
  it("away and back; new results bring it back by themselves; only with the right", async () => {
    const id = (await run()).id;
    await setRunArchived(ds, id, true, user);
    expect((await run()).archived).toBe(true);
    await setRunArchived(ds, id, false, user);
    expect((await run()).archived).toBe(false);
    await setRunArchived(ds, id, true, user);
    await takeSapFiles(ds, [file(RESULTS, oneFile())], user);
    expect((await run()).archived).toBe(false);
    await expect(setRunArchived(ds, id, true, { ...user, can: () => false })).rejects.toThrow();
  });
});

describe("the script writes one file", () => {
  it("the log follows the results, its lines have no TAB, and an earlier log is kept", () => {
    expect(script).toContain(`Const LOG_MAGIC = "${LOG_MAGIC}"`);
    expect(script).toContain("out & LOG_MAGIC & vbCrLf & oldLog & LogText()");
    expect(script).toContain('LogText = Replace(f.ReadAll, vbTab, " ")');
    expect(script).toMatch(/LogSpeedSummary {2,}' before the message box[^\r]*\r\n\s+WriteResults/);
    expect(script).not.toMatch(/SAP hand-over|To export|Waiting for SAP number/);
  });
});
