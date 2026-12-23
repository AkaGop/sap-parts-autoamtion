/** M11.5: a results file counts only for the run it was made from (hardening F-01). */
import { beforeEach, describe, expect, it } from "vitest";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { ensureSeeded } from "../../src/seed/load-seed";
import type { DataService } from "../../src/services/data-service";
import { exportForSap } from "../../src/services/sap-export-service";
import { applyResults, previewResults, takeSapFiles } from "../../src/services/sap-results-service";
import { resultsFileName } from "../../src/services/sap-robot-service";
import { createLocalDataService } from "../../src/services/service-factory";
import { resultLine, resultsFile } from "../sample/results-file";
import { readyParts, sampleSeed } from "../sample/sample-db";

let now = new Date(2026, 11, 3, 12);
const input = () => ({ user: "kelly@x.invalid", can: () => true, now });
let ds: DataService;
let id: string;

const send = async (system: "C48" | "P50" = "P50") =>
  (await exportForSap(ds, { system, partIds: [id], ...input() })).fileName;
const failed = (time = "2026-12-03 12:05") =>
  resultLine({ id, main: "ERROR", status: "ERROR", message: "group not allowed", time });
const created = (matnr: string, time = "2026-12-03 12:05") =>
  resultLine({ id, matnr, main: "OK", nw: "OK", unv: "OK", status: "OK", time });
/** the results with the log of the script behind them, as the script writes it since 2026-12-15 */
const withLog = (row: string, request: string) => {
  const table = new TextDecoder("utf-8", { ignoreBOM: true }).decode(resultsFile(row));
  const log = [
    "2026-12-03 12:04:00  === Create in SAP ===",
    `2026-12-03 12:04:00  Request file: C:\\Users\\k\\Downloads\\${request}  (script version 2026-12-22)`,
  ];
  return new TextEncoder().encode(`${table}SAP-PARTS-LOG\r\n${log.join("\r\n")}\r\n`);
};
const status = async () => (await ds.repo("parts").get(id))!.status;

beforeEach(async () => {
  now = new Date(2026, 11, 3, 12);
  ds = createLocalDataService(new MemoryDriver(), { now: () => now, user: () => "kelly@x.invalid" });
  await ensureSeeded(ds, async () => sampleSeed());
  id = (await readyParts(ds, "P50"))[0]!.id;
});

describe("a results file belongs to one run", () => {
  /** sent, failed, corrected and sent again: the file of the first run is still in Downloads */
  const twice = async () => {
    const first = await send();
    await applyResults(ds, resultsFile(failed()), { ...input(), fileName: resultsFileName(first) });
    expect(await status()).toBe("ready_for_sap");
    now = new Date(2026, 11, 3, 14);
    return { first, second: await send() };
  };

  it("the old file under its own name does not touch the part in the new run", async () => {
    const { first, second } = await twice();
    const old = { name: resultsFileName(first), bytes: resultsFile(failed()) };
    const res = await takeSapFiles(ds, [old], input());
    expect(res.failed).toEqual([]);
    expect(await status()).toBe("in_handover");
    const said = [...res.notTaken.map((r) => r.note), ...res.problems.map((p) => p.problem)].join(" ");
    expect(said).toMatch(/earlier run/);
    // the right file is still taken
    const good = await applyResults(ds, resultsFile(created("6023001", "2026-12-03 14:05")), {
      ...input(),
      fileName: resultsFileName(second),
    });
    expect(good.created).toEqual([id]);
  });

  it("downloaded twice or renamed: the log inside names the run", async () => {
    const { first, second } = await twice();
    for (const name of [resultsFileName(first).replace(".txt", " (1).txt"), "results.txt"]) {
      const res = await takeSapFiles(ds, [{ name, bytes: withLog(failed(), first) }], input());
      expect(res.failed).toEqual([]);
    }
    expect(await status()).toBe("in_handover");
    const res = await takeSapFiles(
      ds,
      [{ name: "results.txt", bytes: withLog(created("6023001"), second) }],
      input(),
    );
    expect(res.created).toEqual([id]);
  });

  it("renamed and without a log: the same row was taken with the first run already", async () => {
    await twice();
    const res = await takeSapFiles(ds, [{ name: "old.txt", bytes: resultsFile(failed()) }], input());
    expect(res.failed).toEqual([]);
    expect(await status()).toBe("in_handover");
  });

  it("a number from an earlier run is not taken, but said", async () => {
    const { first } = await twice();
    const pre = await previewResults(ds, resultsFile(created("6023009")), resultsFileName(first));
    expect(pre.rows[0]).toMatchObject({ outcome: "extra", part_id: null });
    expect(pre.rows[0]!.note).toMatch(/6023009/);
  });

  it("a results file of C48 never counts for a part in P50", async () => {
    await send();
    const name = "SAP_results_2026-12-01_0900_C48.txt";
    const res = await takeSapFiles(ds, [{ name, bytes: resultsFile(created("6023001")) }], input());
    expect(res.created).toEqual([]);
    expect(await status()).toBe("in_handover");
    const said = [...res.notTaken.map((r) => r.note), ...res.problems.map((p) => p.problem)].join(" ");
    expect(said).toMatch(/C48/);
  });
});

describe("what the app already knows is not lost", () => {
  it("a second number for a created part is said, not hidden", async () => {
    const name = resultsFileName(await send());
    const bytes = resultsFile(created("6023001"), created("6023002"));
    const res = await takeSapFiles(ds, [{ name, bytes }], input());
    expect(res.created).toEqual([id]);
    expect((await ds.repo("parts").get(id))!.sap_matnr).toBe("6023001");
    expect(res.notTaken.map((r) => r.note).join()).toMatch(/6023002.*already has 6023001/);
  });

  it("stopped half way: the same file again finishes the glossary and the master list", async () => {
    const name = resultsFileName(await send());
    const bytes = resultsFile(created("6023001"));
    const glossary = ds.repo("glossary");
    const real = glossary.create.bind(glossary);
    glossary.create = () => Promise.reject(new Error("no connection"));
    await expect(takeSapFiles(ds, [{ name, bytes }], input())).rejects.toThrow(/no connection/);
    glossary.create = real;
    await takeSapFiles(ds, [{ name, bytes }], input());
    expect(await ds.repo("glossary").count({ sap_matnr: "6023001" } as never)).toBe(1);
    expect(await ds.repo("masterList").count({ sap_matnr: "6023001" } as never)).toBe(1);
  });
});

describe("checked again before SAP", () => {
  it("a part changed directly in the list does not get into the text file", async () => {
    const p = (await ds.repo("parts").get(id))!;
    // as an edit in the SharePoint list would do it: Ready for SAP stays, the value is wrong
    await ds.repo("parts").update(p.id, { material_group: "9999" }, p.version);
    await expect(send()).rejects.toThrow(/does not pass the checks any more/);
    expect(await status()).toBe("ready_for_sap");
    expect(await ds.repo("handovers").count()).toBe(0);
  });
});
