/**
 * M9.7 (decision 90): the SAP file is made right after the filled Excel (one per SAP system), the results are kept
 * per file, and SAP Monitor counts them (last try of each part, reasons, seconds).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  countOutcomes,
  failReasons,
  MAX_MESSAGE,
  monitorRows,
  rowsFor,
  type StoredResult,
} from "../../src/domain/sap-monitor";
import { RESULT_HEADERS } from "../../src/domain/sap-request";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { ensureSeeded } from "../../src/seed/load-seed";
import type { SeedFile } from "../../src/seed/seed-format";
import type { DataService } from "../../src/services/data-service";
import { requestFilesFor } from "../../src/services/sap-export-service";
import { loadMonitor } from "../../src/services/sap-monitor-service";
import { applyResults, enterSapNumber, markNotCreated } from "../../src/services/sap-results-service";
import { loadSettings, saveSetting } from "../../src/services/settings-service";
import { loadPartRules } from "../../src/services/part-rules";
import { partErrors, releaseWaiting, runAction } from "../../src/services/workflow-service";
import { createLocalDataService } from "../../src/services/service-factory";

const root = resolve(import.meta.dirname, "../..");
const seed = JSON.parse(readFileSync(resolve(root, "public/seed/seed.json"), "utf8")) as SeedFile;
const today = new Date(2026, 11, 15, 9, 30);
const all = () => true;
const user = { user: "kelly@x.invalid", can: all, now: today };
let ds: DataService;

beforeEach(async () => {
  ds = createLocalDataService(new MemoryDriver(), { now: () => today, user: () => "kelly@x.invalid" });
  await ensureSeeded(ds, async () => structuredClone(seed));
});

/** The sample parts that are Ready for SAP, all in P50. */
async function ready() {
  for (const p of await ds.repo("parts").all({ status: "ready_for_sap" } as never))
    if (p.sap_system !== "P50")
      await ds.repo("parts").update(p.id, { sap_system: "P50" } as never, p.version);
  return (await ds.repo("parts").all({ status: "ready_for_sap" } as never)).slice(0, 2);
}

/** The results file as create_in_sap.vbs writes it. */
const results = (
  rows: { id: string; matnr?: string; unv?: string; status: string; message?: string; s?: string }[],
) =>
  new TextEncoder().encode(
    [
      "SAP-PARTS-RESULTS\t1",
      RESULT_HEADERS.join("\t"),
      ...rows.map((r) =>
        [
          r.id,
          "",
          "",
          r.matnr ?? "",
          r.matnr ? "OK" : "ERROR",
          r.matnr ? "OK" : "",
          r.matnr ? (r.unv ?? "OK") : "",
          r.status,
          r.message ?? "",
          "2026-12-15 09:41",
          r.s ?? "",
        ].join("\t"),
      ),
    ].join("\r\n"),
  );

describe("SAP file right after the filled Excel", () => {
  it("one file per SAP system; the parts are waiting then", async () => {
    const [a, b] = await ready();
    await ds.repo("parts").update(b!.id, { sap_system: "C48" } as never, b!.version);
    const r = await requestFilesFor(ds, [a!.id, b!.id], user);
    expect(r.files.map((f) => f.fileName)).toEqual([
      "SAP_request_2026-12-15_0930_C48.txt",
      "SAP_request_2026-12-15_0930_P50.txt",
    ]);
    expect(r.files.map((f) => f.parts.length)).toEqual([1, 1]);
    expect(r).toMatchObject({ failed: [], noRight: false });
    expect((await ds.repo("parts").get(a!.id))!.status).toBe("in_handover");
  });

  it("two files in the same minute get different names", async () => {
    const [a, b] = await ready();
    await requestFilesFor(ds, [a!.id], user);
    const second = await requestFilesFor(ds, [b!.id], user);
    expect(second.files[0]!.fileName).toBe("SAP_request_2026-12-15_0930-2_P50.txt");
  });

  it("the Excel workflow has no approval, also when the approval step is on", async () => {
    for (const k of ["workflow.approval", "workflow.toFillExcel"])
      await saveSetting(ds, k, true, await loadSettings(ds));
    const rules = (await loadPartRules(ds, await ds.repo("parts").all())).rules;
    const before = await ds.repo("parts").all({ status: "ready_for_check" } as never);
    expect(before.length).toBeGreaterThan(0);
    // old parts in Ready for check go on: complete -> Ready for SAP, else To fill
    expect(await releaseWaiting(ds, before, { ...user, rules })).toBe(before.length);
    for (const p of before) {
      const s = (await ds.repo("parts").get(p.id))!.status;
      expect(s).toBe(partErrors(p, rules) ? "to_fill" : "ready_for_sap");
    }
    const one = (await ready())[0]!;
    const back = await ds.repo("parts").update(one.id, { status: "to_fill" } as never, one.version);
    if (!partErrors(back, rules))
      expect((await runAction(ds, back, "submit", { ...user, rules })).status).toBe("ready_for_sap");
  });

  it("parts that are not Ready for SAP never get into a file", async () => {
    const p = (await ds.repo("parts").all({ status: "to_fill" } as never))[0]!;
    expect(await requestFilesFor(ds, [p.id], user)).toEqual({
      files: [],
      failed: [],
      noRight: false,
    });
  });

  it("without the right Create in SAP: no file, the parts stay Ready for SAP", async () => {
    const [a] = await ready();
    const r = await requestFilesFor(ds, [a!.id], { ...user, can: (p) => p !== "sap.create" });
    expect(r).toMatchObject({ files: [], noRight: true });
    expect((await ds.repo("parts").get(a!.id))!.status).toBe("ready_for_sap");
  });

  it("one system not allowed: the file of the other system is still made", async () => {
    const [a, b] = await ready();
    await ds.repo("parts").update(b!.id, { sap_system: "C48" } as never, b!.version);
    await saveSetting(ds, "export.allowedSystems", ["P50"], await loadSettings(ds));
    const r = await requestFilesFor(ds, [a!.id, b!.id], user);
    expect(r.files.map((f) => f.fileName)).toEqual(["SAP_request_2026-12-15_0930_P50.txt"]);
    expect(r.failed).toEqual([{ system: "C48", reason: expect.stringContaining("C48") as string }]);
    expect((await ds.repo("parts").get(b!.id))!.status).toBe("ready_for_sap");
  });
});

describe("results kept per SAP file", () => {
  const send = async () => {
    const ids = (await ready()).map((p) => p.id);
    const r = await requestFilesFor(ds, ids, user);
    return { ids, run: (await ds.repo("parts").get(r.files[0]!.parts[0]!.id))!.handover_batch_id! };
  };

  it("created with a problem and failed, with seconds; read twice counts once", async () => {
    const { ids, run } = await send();
    const file = results([
      { id: ids[0]!, matnr: "2400001", unv: "ERROR", status: "PARTIAL", message: "UNV stopped", s: "40.0" },
      { id: ids[1]!, status: "ERROR", message: "x".repeat(400), s: "20,5" },
    ]);
    await applyResults(ds, file, user);
    await applyResults(ds, file, user).catch(() => undefined);
    const m = await loadMonitor(ds);
    const mine = rowsFor(m.rows, { run, system: "" });
    expect(countOutcomes(mine)).toEqual({ waiting: 0, created: 1, duplicate: 0, failed: 1 });
    expect(mine.find((r) => r.part_id === ids[0])).toMatchObject({
      partial: true,
      matnr: "2400001",
      unv: "ERROR",
      seconds: 40,
    });
    expect(mine.find((r) => r.part_id === ids[1])!.message).toHaveLength(MAX_MESSAGE);
    expect(m.runs[0]).toMatchObject({ parts: 2, created: 1, failed: 1, seconds: 30.25 });
    const h = (await ds.repo("handovers").get(run))!;
    expect(h.result_summary).toBe("1 created, 1 failed");
    expect(h.imported_at).toBe(today.toISOString());
  });

  it("a failed part sent again: waiting now, the first file still shows it failed", async () => {
    const { ids, run } = await send();
    await applyResults(ds, results([{ id: ids[0]!, status: "ERROR", message: "No class" }]), user);
    await requestFilesFor(ds, [ids[0]!], user);
    const { rows } = await loadMonitor(ds);
    const of = (f: string) => rowsFor(rows, { run: f, system: "" }).filter((r) => r.part_id === ids[0]);
    expect(of("").map((r) => r.outcome)).toEqual(["waiting"]);
    expect(of(run).map((r) => r.outcome)).toEqual(["failed"]);
  });

  it("numbers and reasons typed by hand are in the same file's results", async () => {
    const { ids, run } = await send();
    await enterSapNumber(ds, ids[0]!, "2400009", user);
    await markNotCreated(ds, ids[1]!, "Wrong supplier", user);
    const mine = rowsFor((await loadMonitor(ds)).rows, { run, system: "" });
    expect(mine.map((r) => [r.outcome, r.by_hand]).sort()).toEqual([
      ["created", true],
      ["failed", true],
    ]);
  });
});

describe("SAP Monitor figures", () => {
  const part = (id: string, v: object) => ({ id, status: "created", sap_system: "P50", ...v });
  const name = (id: string) => `Part ${id}`;

  it("files from before M9.7 have no kept results: worked out from the parts, no seconds", () => {
    const runs = [
      { id: "r1", sap_system: "P50", part_ids: ["a", "b", "c", "gone"], exported_at: "2026-12-01T08:00:00Z" },
    ];
    const rows = monitorRows(
      runs,
      [
        part("a", { handover_batch_id: "r1", sap_matnr: "2400001", sap_unv: "failed" }),
        part("b", { handover_batch_id: "r1", status: "ready_for_sap", sap_message: "No class" }),
        part("c", { handover_batch_id: "r1", status: "in_handover" }),
        part("d", { status: "cancelled", sap_message: "No class" }),
        part("e", { status: "to_fill" }),
      ],
      name,
    );
    expect(rowsFor(rows, { run: "", system: "" }).map((r) => [r.part_id, r.outcome, r.seconds])).toEqual(
      expect.arrayContaining([
        ["a", "created", null],
        ["b", "failed", null],
        ["c", "waiting", null],
      ]),
    );
    expect(rows).toHaveLength(3);
    expect(rows.find((r) => r.part_id === "a")!.partial).toBe(true);
  });

  it("the same message with different numbers is one reason, most frequent first", () => {
    const kept = (id: string, message: string): StoredResult => ({
      part_id: id,
      name: id,
      outcome: "failed",
      matnr: "",
      partial: false,
      main: "ERROR",
      new: "",
      unv: "",
      message,
      time: "2026-12-15T08:00:00Z",
      seconds: 1,
    });
    const rows = monitorRows(
      [
        {
          id: "r",
          part_ids: ["a", "b", "c"],
          result_rows: [
            kept("a", "No class"),
            kept("b", "Vendor 1234567 is blocked"),
            kept("c", "Vendor 7654321 is blocked"),
          ],
        },
      ],
      ["a", "b", "c"].map((id) => part(id, { status: "ready_for_sap", handover_batch_id: "r" })),
      name,
    );
    expect(failReasons(rows)).toEqual([
      { reason: "Vendor … is blocked", count: 2 },
      { reason: "No class", count: 1 },
    ]);
  });

  it("filters by SAP system", () => {
    const rows = monitorRows([], [part("a", {}), part("b", { sap_system: "C48" })], name);
    expect(rowsFor(rows, { run: "", system: "C48" }).map((r) => r.part_id)).toEqual(["b"]);
  });
});
