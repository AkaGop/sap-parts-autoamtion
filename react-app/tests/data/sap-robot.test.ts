/**
 * M9.25 (decision 115): the SAP robot. "Start SAP robot" marks a run as waiting; the Power Automate flow writes
 * running / done / failed, the times and the results text into the run's columns (a long text in pieces in
 * SAP_Files); the app takes the results like a dropped results file. Results fixture: the user's run of 2026-12-15.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { robotSilent } from "../../src/domain/sap-monitor";
import { LOG_MAGIC } from "../../src/domain/sap-request";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { MemoryListClient } from "../../src/repositories/sharepoint/list-client";
import { FILES_LIST, PART_CHARS } from "../../src/repositories/sharepoint/mapping";
import { ensureSeeded } from "../../src/seed/load-seed";
import type { DataService } from "../../src/services/data-service";
import { requestFilesFor } from "../../src/services/sap-export-service";
import { loadMonitor, setRunArchived } from "../../src/services/sap-monitor-service";
import {
  cancelRobot,
  resultsFileName,
  robotOn,
  startRobot,
  startRobotFor,
  takeRobotResults,
} from "../../src/services/sap-robot-service";
import { createLocalDataService, createSharePointDataService } from "../../src/services/service-factory";
import { sampleSeed } from "../sample/sample-db";

const dir = resolve(import.meta.dirname, "../fixtures/sap");
const resultsText = readFileSync(resolve(dir, "SAP_results_2026-12-15_1147_C48.txt"), "utf8");
const logText = readFileSync(resolve(dir, "SAP_log_2026-12-15_1148_C48.txt"), "utf8");
const now = new Date(2026, 11, 15, 11, 47);
const later = (min: number) => new Date(now.getTime() + min * 60_000);
const user = { user: "kelly@x.invalid", can: () => true, now };
const PARTS = [
  ["Support Bar", "320-A272-M04-122"],
  ["Side Guide", "320-A119-M04-118"],
  ["Pipe Collar", "320-A119-M04-128"],
  ["Pin Holder", "320-A248-M04-112"],
  ["Stainless Round Bar Pull(Female Screw)", "A-1042-C-6"],
];

describe("SAP robot in the app (lists in memory)", () => {
  let ds: DataService;
  let ids: string[];
  let runId: string;
  /** the results file of the script with the ids of this test's parts, its log inside */
  const results = () =>
    `${resultsText.replace(/SP-2026-000(\d\d)/g, (_, n: string) => ids[Number(n) - 22]!)}${LOG_MAGIC}\r\n${logText}`;
  /** what the flow writes on the run */
  const flow = async (patch: Record<string, unknown>) => {
    const h = (await ds.repo("handovers").get(runId))!;
    await ds.repo("handovers").update(runId, patch as never, h.version);
  };

  beforeEach(async () => {
    ds = createSharePointDataService(new MemoryListClient(), { now: () => now, user: () => user.user });
    await ensureSeeded(ds, async () => structuredClone(sampleSeed()));
    const set = ["id", "version", "created_at", "created_by", "modified_at", "modified_by"];
    const ready = (await ds.repo("parts").all({ status: "ready_for_sap" } as never))[0]!;
    const like = Object.fromEntries(Object.entries(ready).filter(([k]) => !set.includes(k)));
    ids = [];
    for (const [desc_en, mfr_part_no] of PARTS) {
      const p = await ds.repo("parts").create({ ...like, desc_en, mfr_part_no, sap_system: "C48" } as never);
      ids.push(p.id);
    }
    await requestFilesFor(ds, ids, user);
    runId = (await ds.repo("handovers").all())[0]!.id;
  });

  it("start: the run waits for the robot; a second start is refused; cancel only while it waits", async () => {
    await startRobot(ds, runId, user);
    expect((await ds.repo("handovers").get(runId))!.robot_state).toBe("waiting");
    expect((await loadMonitor(ds)).runs[0]!.robot).toMatchObject({ state: "waiting" });
    await expect(startRobot(ds, runId, user)).rejects.toThrow("already works on this run");

    await cancelRobot(ds, runId, user);
    expect((await ds.repo("handovers").get(runId))!.robot_state).toBeNull();
    expect((await loadMonitor(ds)).runs[0]!.robot).toBeNull();

    await startRobot(ds, runId, user);
    await flow({ robot_state: "running", robot_started_at: later(1).toISOString() });
    await expect(cancelRobot(ds, runId, user)).rejects.toThrow("already started");
    await expect(setRunArchived(ds, runId, true, user)).rejects.toThrow("works on this run");
  });

  it("refused in local mode: no flow would ever see the run", async () => {
    const local = createLocalDataService(new MemoryDriver(), { now: () => now, user: () => user.user });
    await expect(startRobot(local, "HO-x", user)).rejects.toThrow("needs the app on SharePoint");
    await ds.repo("settings").create({ key: "workflow.robot", value: true } as never);
    expect(await robotOn(ds)).toBe(true);
    await local.repo("settings").create({ key: "workflow.robot", value: true } as never);
    expect(await robotOn(local)).toBe(false);
  });

  it("the robot never answers: after a while the run can be taken back, late results are still taken once", async () => {
    await startRobot(ds, runId, user);
    const silent = async (min: number) => {
      const r = (await loadMonitor(ds)).runs[0]!;
      return robotSilent(r.robot!, r.parts, later(min));
    };
    expect(await silent(10)).toBe(false);
    expect(await silent(16)).toBe(true);
    await flow({ robot_state: "running", robot_started_at: later(1).toISOString() });
    // 30 minutes and 5 for each of the 5 parts
    expect(await silent(50)).toBe(false);
    expect(await silent(57)).toBe(true);
    await expect(cancelRobot(ds, runId, { ...user, now: later(50) })).rejects.toThrow("already started");
    await cancelRobot(ds, runId, { ...user, now: later(57) });
    expect((await ds.repo("handovers").get(runId))!.robot_state).toBeNull();
    expect((await ds.repo("parts").get(ids[0]!))!.status).toBe("in_handover");

    await flow({
      robot_state: "done",
      robot_finished_at: later(90).toISOString(),
      robot_result: results(),
    });
    expect((await takeRobotResults(ds, { ...user, now: later(91) })).created.length).toBeGreaterThan(0);
    expect((await takeRobotResults(ds, { ...user, now: later(92) })).read).toEqual([]);
  });

  it("start is refused without the right, for an archived run, and when no part waits any more", async () => {
    const noRight = { ...user, can: (p: string) => p !== "sap.create" };
    await expect(startRobot(ds, runId, noRight as never)).rejects.toThrow("right");
    await setRunArchived(ds, runId, true, user);
    await expect(startRobot(ds, runId, user)).rejects.toThrow("archived");
    await setRunArchived(ds, runId, false, user);
    for (const id of ids) {
      const p = (await ds.repo("parts").get(id))!;
      await ds.repo("parts").update(id, { status: "ready_for_sap", handover_batch_id: null }, p.version);
    }
    await expect(startRobot(ds, runId, user)).rejects.toThrow("No part of this run");
  });

  it("done: the results are taken like a dropped results file, once", async () => {
    await startRobot(ds, runId, user);
    await flow({ robot_state: "running", robot_started_at: later(1).toISOString() });
    expect((await takeRobotResults(ds, { ...user, now: later(2) })).read).toEqual([]); // still working

    await flow({ robot_state: "done", robot_finished_at: later(10).toISOString(), robot_result: results() });
    const r = await takeRobotResults(ds, { ...user, now: later(11) });
    expect(r.read).toEqual([runId]);
    expect(r.created).toHaveLength(5);
    const parts = await Promise.all(ids.map((id) => ds.repo("parts").get(id)));
    expect(parts.map((p) => p!.status)).toEqual(Array(5).fill("created"));
    const run = (await loadMonitor(ds)).runs[0]!;
    expect(run.created).toBe(5);
    expect(run.info?.seconds).toBe(562.2); // the log inside was read too
    expect(run.robot).toMatchObject({ state: "done", message: "" });

    expect((await takeRobotResults(ds, { ...user, now: later(12) })).read).toEqual([]); // not again
  });

  it("failed without a results file: nothing is taken, the flow's message is shown, the robot can start again", async () => {
    await startRobot(ds, runId, user);
    await flow({
      robot_state: "failed",
      robot_finished_at: later(3).toISOString(),
      robot_result: "SAP Logon could not be opened",
    });
    expect((await takeRobotResults(ds, { ...user, now: later(4) })).read).toEqual([]);
    const run = (await loadMonitor(ds)).runs[0]!;
    expect(run.robot).toMatchObject({ state: "failed", message: "SAP Logon could not be opened" });
    expect(run.waiting).toBe(5);
    await startRobot(ds, runId, user);
    expect((await ds.repo("handovers").get(runId))!).toMatchObject({
      robot_state: "waiting",
      robot_result: null,
      robot_finished_at: null,
    });
  });

  it("failed with a results file (the script stopped half way): what it did is taken", async () => {
    await startRobot(ds, runId, user);
    await flow({ robot_state: "failed", robot_finished_at: later(5).toISOString(), robot_result: results() });
    expect((await takeRobotResults(ds, { ...user, now: later(6) })).created).toHaveLength(5);
  });

  it("without the right to import results the robot's results wait", async () => {
    await startRobot(ds, runId, user);
    await flow({ robot_state: "done", robot_finished_at: later(10).toISOString(), robot_result: results() });
    const noImport = { ...user, can: (p: string) => p !== "sap.import_results", now: later(11) };
    expect((await takeRobotResults(ds, noImport as never)).read).toEqual([]);
    expect((await ds.repo("parts").get(ids[0]!))!.status).toBe("in_handover");
  });

  it("Save and start SAP robot: the new text files go to the robot; one it cannot take is reported", async () => {
    const run = (await ds.repo("handovers").get(runId))!;
    const r = await startRobotFor(
      ds,
      [
        { fileName: run.file_name, parts: [{ handover_batch_id: runId }] },
        { fileName: "SAP_request_lost.txt", parts: [{ handover_batch_id: "HO-missing" }] },
      ],
      user,
    );
    expect(r.started).toEqual([run.file_name]);
    expect(r.failed).toEqual([
      { file: "SAP_request_lost.txt", reason: expect.stringContaining("not found") },
    ]);
    expect((await ds.repo("handovers").get(runId))!.robot_state).toBe("waiting");
  });

  it("names the results file as the script does", () => {
    expect(resultsFileName("SAP_request_2026-12-22_1424_C48.txt")).toBe(
      "SAP_results_2026-12-22_1424_C48.txt",
    );
  });
});

describe("SAP robot on SharePoint: the flow writes columns and pieces", () => {
  const ctx = () => ({ now: () => new Date("2026-12-22T10:00:00Z"), user: () => "kelly@x.invalid" });
  const LIST = "SAP_Handovers";

  async function setUp() {
    const client = new MemoryListClient();
    const ds = createSharePointDataService(client, ctx());
    const h = await ds.repo("handovers").create({
      sap_system: "C48",
      part_ids: ["SP-1"],
      file_name: "SAP_request_2026-12-22_1000_C48.txt",
      exported_by: "kelly@x.invalid",
      exported_at: "2026-12-22T10:00:00Z",
      robot_state: "waiting",
    } as never);
    const [item] = await client.read(LIST);
    const key = `handovers/${h.id}/robot_result`;
    return { client, ds, h, itemId: String(item!.ID), key };
  }

  it("the columns the flow wrote win over the app's own copy", async () => {
    const { client, ds, h, itemId } = await setUp();
    await client.update(LIST, itemId, {
      robot_state: { Value: "running" },
      robot_started_at: "2026-12-22T10:01:00Z",
    });
    const fresh = await ds.repo("handovers").get(h.id);
    expect(fresh).toMatchObject({ robot_state: "running", robot_started_at: "2026-12-22T10:01:00.000Z" });
    expect((await createSharePointDataService(client, ctx()).repo("handovers").all())[0]!.robot_state).toBe(
      "running",
    );
  });

  it("a long results text comes in pieces: get joins them, all does not; an incomplete one is not used", async () => {
    const { client, ds, h, itemId, key } = await setUp();
    const text = "R".repeat(PART_CHARS) + "S".repeat(100);
    await client.create(FILES_LIST, { file_key: key, part_no: 2, part_count: 2, content: "S".repeat(100) });
    await client.create(FILES_LIST, {
      file_key: key,
      part_no: 1,
      part_count: 2,
      content: "R".repeat(PART_CHARS),
    });
    await client.update(LIST, itemId, { robot_state: { Value: "done" }, robot_result: "" });
    expect((await ds.repo("handovers").get(h.id))!.robot_result).toBe(text);
    expect(
      (await createSharePointDataService(client, ctx()).repo("handovers").all())[0]!.robot_result,
    ).toBeNull();

    // the app saves the run: the text is not written back, data_json never holds it, the flow's columns stay
    const cur = (await ds.repo("handovers").get(h.id))!;
    await ds.repo("handovers").update(h.id, { imported_at: "2026-12-22T10:30:00Z" } as never, cur.version);
    const [item] = await client.read(LIST);
    expect(item!.robot_result).toBe("");
    expect(JSON.parse(String(item!.data_json)).robot_result).toBeNull();
    expect(item!.robot_state).toEqual({ Value: "done" });
    expect((await ds.repo("handovers").get(h.id))!.robot_result).toBe(text);

    const [one] = await client.read(FILES_LIST, { file_key: key });
    await client.remove(FILES_LIST, String(one!.ID));
    expect((await ds.repo("handovers").get(h.id))!.robot_result).toBeNull(); // the empty column
  });

  it("deleting the run removes the pieces", async () => {
    const { client, ds, h, key } = await setUp();
    await client.create(FILES_LIST, { file_key: key, part_no: 1, part_count: 1, content: "x" });
    const cur = (await ds.repo("handovers").get(h.id))!;
    await ds.repo("handovers").remove(h.id, cur.version);
    expect(await client.read(FILES_LIST, { file_key: key })).toHaveLength(0);
  });
});

describe("SAP robot: what is refused", () => {
  const make = async () => {
    const ds = createSharePointDataService(new MemoryListClient(), { now: () => now, user: () => user.user });
    const run = (extra: object) =>
      ds.repo("handovers").create({
        file_name: "SAP_request_1.txt",
        sap_system: "C48",
        part_ids: ["gone"],
        exported_by: user.user,
        exported_at: now.toISOString(),
        ...extra,
      } as never);
    return { ds, run };
  };

  it("no right, a run that is gone, archived, without waiting parts or already started", async () => {
    const { ds, run } = await make();
    const none = { ...user, can: () => false };
    await expect(startRobot(ds, "x", none)).rejects.toThrow(/do not have the right/);
    await expect(cancelRobot(ds, "x", none)).rejects.toThrow(/do not have the right/);
    await expect(startRobot(ds, "x", user)).rejects.toThrow(/not found/);
    await expect(cancelRobot(ds, "x", user)).rejects.toThrow(/not found/);
    await expect(startRobot(ds, (await run({})).id, user)).rejects.toThrow(/No part of this run/);
    const old = await run({ archived_at: now.toISOString() });
    await expect(startRobot(ds, old.id, user)).rejects.toThrow(/archived/);
    await expect(startRobot(ds, (await run({ robot_state: "running" })).id, user)).rejects.toThrow(/already/);
    expect((await takeRobotResults(ds, none)).read).toEqual([]);
    const out = await startRobotFor(ds, [{ fileName: "a.txt", parts: [{}] }], user);
    expect(out.failed).toEqual([{ file: "a.txt", reason: expect.stringContaining("not found") as string }]);
  });
});
