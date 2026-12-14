/**
 * M8.2 Create in SAP (decision 77): the request file for create_in_sap.vbs and its results file back. The results
 * are written here exactly as the script writes them (same header, same escaping), and the script's own constants
 * are read from public/sap-script/create_in_sap.vbs so both sides cannot drift apart.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  buildRequestFile,
  esc,
  FORMAT_VERSION,
  REQUEST_MAGIC,
  RESULT_HEADERS,
  SCRIPT_VERSION,
  RESULTS_MAGIC,
  resultsTextToWorkbook,
  unesc,
} from "../../src/domain/sap-request";
import { readResults } from "../../src/domain/sap-results";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { ensureSeeded } from "../../src/seed/load-seed";
import {
  SAP_TEST_COUNT,
  TEST_TAG,
  addSapTestParts,
  makeSapTestParts,
  runCode,
} from "../../src/seed/sap-test-parts";
import type { SeedFile } from "../../src/seed/seed-format";
import type { DataService } from "../../src/services/data-service";
import {
  exportCandidates,
  exportForSap,
  logonEntry,
  requestFileName,
  sentFile,
} from "../../src/services/sap-export-service";
import { applyResults, previewResults } from "../../src/services/sap-results-service";
import { createLocalDataService } from "../../src/services/service-factory";

const root = resolve(import.meta.dirname, "../..");
const seed = JSON.parse(readFileSync(resolve(root, "public/seed/seed.json"), "utf8")) as SeedFile;
const script = readFileSync(resolve(root, "public/sap-script/create_in_sap.vbs"), "ascii");
const today = new Date(2026, 11, 7, 9, 30);
const all = () => true;
const user = { user: "kelly@x.invalid", can: all, now: today };
const noTemplate = async () => {
  throw new Error("the request file needs no Excel template");
};
let ds: DataService;

beforeEach(async () => {
  ds = createLocalDataService(new MemoryDriver(), { now: () => today, user: () => "kelly@x.invalid" });
  await ensureSeeded(ds, async () => structuredClone(seed));
});

/** One TAB separated results line, as create_in_sap.vbs writes it. */
function resultLine(v: {
  id: string;
  desc?: string;
  mfr?: string;
  matnr?: string;
  main?: string;
  nw?: string;
  unv?: string;
  status: string;
  message?: string;
}) {
  return [
    v.id,
    v.desc ?? "",
    v.mfr ?? "",
    v.matnr ?? "",
    v.main ?? "",
    v.nw ?? "",
    v.unv ?? "",
    v.status,
    v.message ?? "",
    "2026-12-07 09:41",
  ]
    .map(esc)
    .join("\t");
}
const resultsFile = (...rows: string[]) =>
  new TextEncoder().encode(
    "\uFEFF" +
      [`${RESULTS_MAGIC}\t${FORMAT_VERSION}`, RESULT_HEADERS.join("\t"), ...rows].join("\r\n") +
      "\r\n",
  );

/** The test data has several parts Ready for SAP in P50 (one in C48). */
async function sendP50() {
  const { parts } = await exportCandidates(ds, "P50");
  expect(parts.length).toBeGreaterThan(1);
  return exportForSap(ds, {
    system: "P50",
    partIds: parts.map((p) => p.id),
    ...user,
    template: noTemplate,
    format: "script",
  });
}

describe("file format", () => {
  it("escapes TAB, line breaks and backslashes and reads them back", () => {
    const s = "a\tb\nc\r\nd\\e";
    expect(esc(s)).toBe("a\\tb\\nc\\nd\\\\e");
    expect(unesc(esc(s))).toBe("a\tb\nc\nd\\e");
    expect(unesc("C:\\\\temp")).toBe("C:\\temp");
  });

  it("the script uses the same magic words, format version and result columns as the app", () => {
    expect(script).toContain(`Const FORMAT_VERSION = "${FORMAT_VERSION}"`);
    expect(script).toContain(`Const REQUEST_MAGIC = "${REQUEST_MAGIC}"`);
    expect(script).toContain(`Const RESULTS_MAGIC = "${RESULTS_MAGIC}"`);
    const cols = RESULT_HEADERS.map((h) => `"${h}"`);
    const flat = script.replace(/\s*_\r?\n\s*/g, " ");
    expect(flat).toContain(cols.join(", "));
  });

  it("the script is plain ASCII with Windows line endings (Windows Script Host reads it as ANSI)", () => {
    expect([...script].some((c) => c.charCodeAt(0) > 127)).toBe(false);
    expect(script.split("\r\n").length).toBe(script.split("\n").length);
  });

  it("the script reads each screen in one call when SAP GUI can, and falls back to element by element", () => {
    expect(script).toContain("session.GetObjectTree(root,");
    expect(script).toContain("Set recs = TreeByWalk(Find(root))");
    // the old element-by-element walk is only used through the fallback
    expect(script).not.toMatch(/\bWalk\(/);
    // what SAP answered is dropped whenever SAP answers again
    expect(script).toMatch(/Sub Settle\(\)[\s\S]{0,400}treeCache\.RemoveAll/);
  });

  it("the script speeds SAP GUI up only while it runs and always sets it back", () => {
    expect(script).toContain("sapApp.HistoryEnabled = False");
    expect(script).toContain("sapApp.AllowSystemMessages = False");
    expect(script).toMatch(
      /Sub RestoreSapGui\(\)[\s\S]{0,500}UnlockSessionUI[\s\S]{0,300}HistoryEnabled = oldHistory/,
    );
    // Main restores after RunAll, even when RunAll stopped with an error
    expect(script).toMatch(/On Error Resume Next\s+RunAll[\s\S]{0,500}RestoreSapGui/);
  });

  it("the script resumes with the results file of the same request and runs quietly for the robot", () => {
    // SAP_request_<stamp>_<system>.txt -> SAP_results_<stamp>_<system>.txt
    expect(script).toContain(`ResultsNameFor = "SAP_results_" & Mid(requestName, 13)`);
    expect("SAP_request_".length + 1).toBe(13);
    expect(script).toMatch(/Case "OK", "DUPLICATE"/);
    expect(script).toContain(`HasSwitch("/quiet")`);
    expect(script).toContain(`HasSwitch("/confirm-p50")`);
    expect(script).toContain("WScript.Quit exitCode");
  });

  it("no Sub or Function is defined twice (VBScript would take the last one silently)", () => {
    const names = [...script.matchAll(/^(?:Sub|Function)\s+(\w+)/gim)].map((m) => m[1]!.toLowerCase());
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
  });

  it("the log ends with a speed summary, also after a stop (M8.2d)", () => {
    expect(script).toMatch(/Sub StepEnd\(name\)[\s\S]{0,120}AddStat name, s/);
    expect(script).toContain(`AddStat "whole part", secsNum`);
    expect(script).toContain(`AddStat "open SAP", SecsSince(stepStart)`);
    expect(script).toContain(`If logFile <> "" And Not summaryDone Then LogSpeedSummary`);
    expect(script).toContain(`LogLine "==== Speed summary ===="`);
    expect(script).toMatch(/parts per hour/);
    expect(script).toMatch(/Slowest parts:/);
  });

  it("NEW/UNV: the view list may come after the org. levels; a just-saved material is still locked (M8.2e)", () => {
    // C48 2026-12-07: SAP opened the Org. Levels popup first and SetViews failed ("View selection table not found")
    const open = script.slice(script.indexOf("Sub OpenViews("), script.indexOf("Sub SetViews("));
    expect(open).toMatch(/ElseIf ViewTableShown\(\) Then[\s\S]{0,120}SetViews views/);
    expect(open).not.toMatch(/Or HasPopup\(1\) Then\s+SetViews/);
    expect(open).toContain(`PressId "wnd[1]/tbar[0]/btn[5]"`); // Select View(s) on the Org. Levels popup
    expect(open).toContain("WaitWhileLocked");
    expect(script).toMatch(/Sub WaitWhileLocked\(\)[\s\S]{0,400}WScript\.Sleep 2000/);
    expect(script).toMatch(/InStr\(t, "locked by"\) > 0/);
    // an existing valuation type is still recognised
    expect(open).toMatch(/note = PopupText\(2\)[\s\S]{0,300}StopIfAlreadyThere note/);
  });

  it("NEW/UNV already in SAP: popup or status bar, the step is done and the app gets a note (M9.4)", () => {
    const open = script.slice(script.indexOf("Sub OpenViews("), script.indexOf("Function SaysAlreadyThere("));
    // status bar: while the Org. Levels box is still open (before "not accepted") and after it closed
    expect(open).toMatch(/StopIfAlreadyThere StatusText\(\)[\s\S]{0,250}Org\. levels not accepted/);
    expect(open).toMatch(/StopIfAlreadyThere StatusText\(\)\s+CheckStatus "org levels"/);
    // only once the valuation type was typed: before that the message says nothing about NEW / UNV
    expect(open).toMatch(/currentStep = [^\n]+\s+valTypeTyped = False/);
    expect(script).toContain("If valTypeTyped Then SaysAlreadyThere = IsAlreadyMaintained(text)");
    const val = script.slice(script.indexOf("Sub CreateValuationType("), script.indexOf("Sub VerifyPoText("));
    expect(val.indexOf("If SaysAlreadyThere(msg)")).toBeLessThan(val.indexOf("Accounting 1 not reached"));
    expect(val.match(/NoteAlreadyThere which, /g)).toHaveLength(3);
    expect(script).toContain('AddWarning which & " was already in SAP, not changed"');
  });

  it("stops when the SAP connection is lost instead of failing every later part (M8.2e)", () => {
    expect(script).toMatch(/Function SessionAlive\(\)[\s\S]{0,300}session\.Info\.SystemName/);
    expect(script).toMatch(
      /If Not SessionAlive\(\) Then\s+If Not Reconnect\(\) Then lostAt = i \+ 1: Exit Do/,
    );
    expect(script).toMatch(
      /If outcome = "ERROR" And Not SessionAlive\(\) Then\s+[^\n]*\n\s+resultLines\.Remove/,
    );
    expect(script).toContain(`LogLine "STOP: connection to SAP lost at part "`);
    expect(script).toContain("If nErr = 0 And lostAt = 0 Then exitCode = 0");
  });

  it("a second run finishes NEW/UNV of parts created earlier instead of making a second material (M8.2e)", () => {
    expect(script).toMatch(
      /Case "PARTIAL"[\s\S]{0,200}Unesc\(f\(3\)\)\) <> "" And \(f\(5\) <> "OK" Or f\(6\) <> "OK"\)/,
    );
    expect(script).toContain("finishParts(Unesc(f(0))) = Trim(Unesc(f(3)))");
    expect(script).toContain("outcome = ProcessPart(p, known)");
    expect(script).toMatch(/dupOn = IsYes\(Setting\("duplicate_check", "Y"\)\) And known = ""/);
    expect(script).toContain(`If errText = "" And status = "" And known = "" Then`);
  });

  it("one copy of the script: the request names the script version it needs, an older copy stops (M8.2f)", () => {
    expect(SCRIPT_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(script).toContain(`Const SCRIPT_VERSION = "${SCRIPT_VERSION}"`);
    expect(script).toContain(`Case "script": needVersion = Trim(f(1))`);
    expect(script).toMatch(
      /If needVersion <> "" And needVersion > SCRIPT_VERSION Then[\s\S]{0,400}Exit Function/,
    );
  });

  it("only one copy runs at a time on a PC; a crashed copy frees the block after 15 minutes (M8.2f)", () => {
    expect(script).toContain('"create_in_sap.running"');
    expect(script).toContain("Const RUN_LOCK_MINUTES = 15");
    expect(script).toMatch(/Sub RunAll\(\)[\s\S]{0,200}If Not TakeRunLock\(\) Then Exit Sub/);
    expect(script).toContain("fso.CreateTextFile(runLock, False)");
    expect(script).toMatch(/RestoreSapGui\r\n\s+FreeRunLock/);
    expect(script).toMatch(/TouchRunLock reqPath, "part " & \(i \+ 1\)/);
  });

  it("builds one block per part with its fields, descriptions, class, characteristics and PO texts", () => {
    const text = buildRequestFile({
      system: "C48",
      logon: "ERP_CONSOLIDATION_C48_SSO",
      created: "2026-12-07 09:30",
      by: "kelly",
      settings: { plant: "0230", views_main: "Basic Data 1;Purchasing" },
      parts: [
        {
          id: "SP-1",
          name: "Bottom frame",
          info: { mfr_part_no: "320-A272-M04-101" },
          screens: [
            {
              id: "initial",
              fields: [
                { key: "industry_sector", label: "Industry", tech: "RMMG1-MBRSH", value: "E", kind: "text" },
              ],
            },
            {
              id: "basic1",
              fields: [
                {
                  key: "desc_en",
                  label: "Description",
                  tech: "MAKT-MAKTX",
                  value: "Bottom frame",
                  kind: "text",
                },
                {
                  key: "item_cat_group",
                  label: "Item cat",
                  tech: "MARA-MTPOS_MARA",
                  value: "",
                  kind: "proposed",
                },
              ],
            },
            {
              id: "purchasing",
              fields: [
                { key: "batch_managed", label: "Batch", tech: "MARA-XCHPF", value: "", kind: "check" },
              ],
            },
            {
              id: "descriptions",
              fields: [{ key: "desc_DE", label: "DE", tech: "", value: "Rahmen", kind: "text" }],
            },
            {
              id: "classification",
              fields: [
                { key: "class_name", label: "Class", tech: "RMCLF-CLASS", value: "ECL_B_1", kind: "text" },
                { key: "char_x", label: "Use for (en)", tech: "", value: "DSM; ECP", kind: "text" },
              ],
            },
            {
              id: "poText",
              fields: [
                { key: "po_en", label: "EN", tech: "", value: "320-A272\nBottom frame", kind: "multiline" },
              ],
            },
          ],
        },
      ],
    });
    const lines = text.split("\r\n");
    expect(lines[0]).toBe("SAP-PARTS-REQUEST\t1");
    expect(lines[1]).toBe(`script\t${SCRIPT_VERSION}`);
    expect(lines).toContain("setting\tplant\t0230");
    expect(lines).toContain("part\tSP-1\tBottom frame");
    expect(lines).toContain("field\tinitial\tRMMG1-MBRSH\tcombo\tIndustry\tE");
    expect(lines).toContain("field\tbasic1\tMAKT-MAKTX\ttext\tDescription\tBottom frame");
    expect(lines.some((l) => l.includes("MTPOS_MARA"))).toBe(false); // proposed by SAP: not typed
    expect(lines).toContain("field\tpurchasing\tMARA-XCHPF\tcheck\tBatch\t"); // unticked box is sent
    expect(lines).toContain("desc\tDE\tRahmen");
    expect(lines).toContain("class\tECL_B_1");
    expect(lines).toContain("char\tUse for (en)\tDSM; ECP");
    expect(lines).toContain("po\tEN\t320-A272\\nBottom frame");
    expect(lines.at(-2)).toBe("end");
  });

  it("file name and SAP Logon entry", () => {
    expect(requestFileName(today, "C48")).toBe("SAP_request_2026-12-07_0930_C48.txt");
    expect(logonEntry({ sap_logon_c48: " MY_C48 " }, "C48")).toBe("MY_C48");
    expect(logonEntry({}, "P50")).toBe("ERP_PRODUCTION_P50_SSO");
  });

  it("a results file is matched by the app id, not by description and part number", () => {
    const { workbook, problem } = resultsTextToWorkbook(
      new TextDecoder().decode(
        resultsFile(
          resultLine({ id: "B", desc: "changed in SAP", status: "OK", matnr: "6021767", main: "OK" }),
          resultLine({ id: "Z", desc: "Part A", mfr: "A", status: "OK", matnr: "6021768" }),
        ),
      ),
    );
    expect(problem).toBe("");
    const parts = [
      { id: "A", status: "in_handover", desc_en: "Part A", mfr_part_no: "A" },
      { id: "B", status: "in_handover", desc_en: "Part B", mfr_part_no: "B" },
    ];
    const res = readResults(workbook, parts);
    expect(res.rows.map((r) => [r.part_id, r.outcome])).toEqual([
      ["B", "created"],
      [null, "extra"],
    ]);
  });

  it("refuses other files and other format versions", () => {
    expect(resultsTextToWorkbook("hello").problem).toMatch(/not a results file/);
    expect(resultsTextToWorkbook(`${RESULTS_MAGIC}\t9\n`).problem).toMatch(/format 9/);
  });
});

describe("Create in SAP", () => {
  it("needs its own right", async () => {
    const { parts } = await exportCandidates(ds, "C48");
    await expect(
      exportForSap(ds, {
        system: "C48",
        partIds: [parts[0]!.id],
        ...user,
        can: (p) => p !== "sap.create",
        template: noTemplate,
        format: "script",
      }),
    ).rejects.toThrow(/cannot create parts in SAP/);
  });

  it("writes the request file with every chosen part and moves them to Sent to SAP", async () => {
    const res = await sendP50();
    expect(res.fileName).toBe("SAP_request_2026-12-07_0930_P50.txt");
    const text = new TextDecoder().decode(res.bytes);
    const lines = text.split("\r\n");
    expect(lines[0]).toBe(`${REQUEST_MAGIC}\t${FORMAT_VERSION}`);
    expect(lines).toContain("system\tP50");
    expect(lines).toContain("logon\tERP_PRODUCTION_P50_SSO");
    expect(lines).toContain("setting\tallowed_systems\tP50");
    expect(lines.filter((l) => l.startsWith("part\t")).length).toBe(res.parts.length);
    expect(lines.filter((l) => l === "end").length).toBe(res.parts.length);
    // every MM01 value comes ready: e.g. the plant for the org. levels and valuation types NEW / UNV
    expect(lines.some((l) => l.startsWith("field\torg\tRMMG1-WERKS\ttext\t"))).toBe(true);
    expect(lines.some((l) => l.startsWith("field\tvalNew\tRMMG1-BWTAR\t"))).toBe(true);
    expect(lines.some((l) => l.startsWith("field\tvalUnv\tMBEW-BKLAS\t"))).toBe(true);
    for (const p of res.parts) expect(p.status).toBe("in_handover");
    // the file is kept: each part offers "download the file it was sent in"
    const kept = await sentFile(ds, res.parts[0]!);
    expect(kept.name).toBe(res.fileName);
    expect(kept.mime).toBe("text/plain");
  });

  it("results back: created, already in SAP, SAP error, sent again and partly created", async () => {
    const res = await sendP50();
    const [a, b] = res.parts;
    const file = resultsFile(
      resultLine({
        id: a!.id,
        matnr: "6021767",
        main: "OK",
        nw: "OK",
        unv: "OK",
        status: "OK",
        message: "NEW was already in SAP, not changed",
      }),
      resultLine({
        id: b!.id,
        status: "DUPLICATE",
        message: "Already in SAP: 6012345 (same Mfr Part Number)",
      }),
    );
    const pre = await previewResults(ds, file);
    expect(pre.problem).toBe("");
    expect(pre.rows.map((r) => r.outcome)).toEqual(["created", "duplicate"]);

    const out = await applyResults(ds, file, { ...user, fileName: "SAP_results_2026-12-07_0941_P50.txt" });
    expect(out.created).toEqual([a!.id]);
    const pa = (await ds.repo("parts").get(a!.id))!;
    expect(pa.status).toBe("created");
    expect(pa.sap_matnr).toBe("6021767");
    expect(pa.sap_new).toBe("ok");
    expect(pa.sap_message).toBe("NEW was already in SAP, not changed");
    expect((await ds.repo("masterList").all({ sap_matnr: "6021767" } as never)).length).toBe(1);
    const pb = (await ds.repo("parts").get(b!.id))!;
    expect(pb.status).toBe("ready_for_sap");
    expect(pb.sap_message).toMatch(/Already in SAP: 6012345/);
    // reading the same file again changes nothing
    expect((await applyResults(ds, file, user)).created).toEqual([]);

    // SAP error (C48): back to To export with SAP's message
    const c48 = await exportForSap(ds, {
      system: "C48",
      partIds: (await exportCandidates(ds, "C48")).parts.map((p) => p.id),
      ...user,
      template: noTemplate,
      format: "script",
    });
    const c = c48.parts[0]!;
    await applyResults(
      ds,
      resultsFile(
        resultLine({
          id: c.id,
          main: "ERROR",
          status: "ERROR",
          message: "[SP09] Manufacturer 460264 does not exist",
        }),
      ),
      user,
    );
    const pc = (await ds.repo("parts").get(c.id))!;
    expect(pc.status).toBe("ready_for_sap");
    expect(pc.sap_message).toMatch(/Manufacturer 460264/);

    // send the "already in SAP" part again: created, but valuation type NEW failed
    const again = await exportForSap(ds, {
      system: "P50",
      partIds: [b!.id],
      ...user,
      template: noTemplate,
      format: "script",
    });
    expect(again.parts[0]!.status).toBe("in_handover");
    await applyResults(
      ds,
      resultsFile(
        resultLine({
          id: b!.id,
          matnr: "6021770",
          main: "OK",
          nw: "ERROR",
          status: "PARTIAL",
          message: "valuation type NEW: save failed",
        }),
      ),
      user,
    );
    const pb2 = (await ds.repo("parts").get(b!.id))!;
    expect(pb2.status).toBe("created");
    expect(pb2.sap_matnr).toBe("6021770");
    expect(pb2.sap_new).toBe("failed");
    expect(pb2.sap_message).toMatch(/NEW: save failed/);
  });
});

describe("SAP test parts for the speed test (M8.2d, M8.2e)", () => {
  it("copies the Ready for SAP parts with a new test code, max 40 characters, Ready for SAP in C48", async () => {
    const before = await ds.repo("parts").count();
    const r = await addSapTestParts(ds, 50, "C48");
    expect(r.count).toBe(50);
    expect(r.removed).toBe(0);
    expect(r.run).toMatch(/^[0-9A-Z]{4}$/);
    const copies = (await ds.repo("parts").all()).filter((p) => String(p.desc_en).includes(` T${r.run}`));
    expect(copies).toHaveLength(50);
    expect(await ds.repo("parts").count()).toBe(before + 50);
    expect(new Set(copies.map((p) => p.mfr_part_no)).size).toBe(50);
    expect(new Set(copies.map((p) => p.desc_en)).size).toBe(50);
    for (const p of copies) {
      expect(p.status).toBe("ready_for_sap");
      expect(p.sap_system).toBe("C48");
      expect(String(p.desc_en).length).toBeLessThanOrEqual(40);
      expect(p.sap_matnr ?? "").toBe("");
      expect(p.class_name).toBeTruthy();
    }
    // they go to SAP like any other part: Create in SAP offers all of them for C48
    const { parts } = await exportCandidates(ds, "C48");
    expect(parts.filter((p) => String(p.desc_en).includes(` T${r.run}`))).toHaveLength(50);
  });

  it("a new batch has 3 parts and first removes the earlier test parts not sent yet; real parts stay", async () => {
    expect(SAP_TEST_COUNT).toBe(3);
    const real = (await ds.repo("parts").all({ status: "ready_for_sap" })).filter(
      (p) => !TEST_TAG.test(String(p.desc_en)),
    );
    const first = await addSapTestParts(ds);
    await new Promise((r) => setTimeout(r, 1100)); // new run code
    const second = await addSapTestParts(ds);
    expect(second.count).toBe(3);
    expect(second.removed).toBeGreaterThanOrEqual(first.count);
    const ready = await ds.repo("parts").all({ status: "ready_for_sap" });
    const tests = ready.filter((p) => TEST_TAG.test(String(p.desc_en)));
    expect(tests).toHaveLength(3);
    expect(tests.every((p) => String(p.desc_en).includes(` T${second.run}`))).toBe(true);
    expect(
      ready
        .filter((p) => !TEST_TAG.test(String(p.desc_en)))
        .map((p) => p.id)
        .sort(),
    ).toEqual(real.map((p) => p.id).sort());
  });

  it("a second batch gets a new code and never copies a copy", () => {
    expect(runCode(1_000_000_000)).not.toBe(runCode(1_000_001_000));
    const t = { id: "x", desc_en: "Ball valve DN15 PVC", mfr_part_no: "ART-546", status: "ready_for_sap" };
    const [c] = makeSapTestParts([t as never], 1, "C48", "AB12");
    expect(c).toMatchObject({ desc_en: "Ball valve DN15 PVC TAB1201", mfr_part_no: "ART-546-TAB1201" });
    expect((c as Record<string, unknown>).id).toBeUndefined();
    expect(() => makeSapTestParts([], 1, "C48", "AB12")).toThrow(/No part is Ready for SAP/);
  });
});
