/** Decision 126: the SAP robot through a synced folder of the library, without a cloud flow. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { fromBase64 } from "../../src/domain/base64";
import { LibraryFiles } from "../../src/repositories/sharepoint/library-files";
import { MemoryListClient } from "../../src/repositories/sharepoint/list-client";
import { SharePointError } from "../../src/repositories/sharepoint/sharepoint-error";
import { ensureSeeded } from "../../src/seed/load-seed";
import type { DataService } from "../../src/services/data-service";
import { requestFilesFor } from "../../src/services/sap-export-service";
import {
  cancelRobot,
  resultsFileName,
  robotTakes,
  startRobot,
  startRobotFor,
  takeRobotResults,
} from "../../src/services/sap-robot-service";
import { createSharePointDataService } from "../../src/services/service-factory";
import { MemoryLibrary } from "../helpers/memory-library";
import { sampleSeed } from "../sample/sample-db";

const FOLDER = "/SAP_Documents/Robot";
const resultsText = readFileSync(
  resolve(import.meta.dirname, "../fixtures/sap/SAP_results_2026-12-15_1147_C48.txt"),
  "utf8",
);
const now = new Date(2026, 11, 15, 11, 47);
const later = (min: number) => new Date(now.getTime() + min * 60_000);
const user = { user: "kelly@x.invalid", can: () => true, now };
const DESC = [
  ["Support Bar", "320-A272-M04-122"],
  ["Side Guide", "320-A119-M04-118"],
  ["Pipe Collar", "320-A119-M04-128"],
  ["Pin Holder", "320-A248-M04-112"],
  ["Stainless Round Bar Pull(Female Screw)", "A-1042-C-6"],
];

describe("SAP robot through the synced folder", () => {
  let ds: DataService;
  let lib: MemoryLibrary;
  let ids: string[];
  let runId: string;
  let request: string;
  let answer: string;
  const run = async () => (await ds.repo("handovers").get(runId))!;
  const look = (min: number) => takeRobotResults(ds, { ...user, now: later(min) });
  const put = (text: string) => lib.files.set(answer, new TextEncoder().encode(text));
  const results = () =>
    `\uFEFF${resultsText.replace(/^\uFEFF/, "").replace(/SP-2026-000(\d\d)/g, (_, n: string) => ids[Number(n) - 22]!)}`;

  beforeEach(async () => {
    lib = new MemoryLibrary();
    ds = createSharePointDataService(
      new MemoryListClient(),
      { now: () => now, user: () => user.user },
      new LibraryFiles(lib, "https://x.invalid/sites/P"),
    );
    await ensureSeeded(ds, async () => structuredClone(sampleSeed()));
    await ds.repo("settings").create({ key: "workflow.robot", value: true } as never);
    await ds.repo("settings").create({ key: "workflow.robotWay", value: "FOLDER" } as never);
    const set = ["id", "version", "created_at", "created_by", "modified_at", "modified_by"];
    const ready = (await ds.repo("parts").all({ status: "ready_for_sap" } as never))[0]!;
    const like = Object.fromEntries(Object.entries(ready).filter(([k]) => !set.includes(k)));
    ids = [];
    for (const [desc_en, mfr_part_no] of DESC)
      ids.push(
        (await ds.repo("parts").create({ ...like, desc_en, mfr_part_no, sap_system: "C48" } as never)).id,
      );
    await requestFilesFor(ds, ids, user);
    const h = (await ds.repo("handovers").all())[0]!;
    runId = h.id;
    request = `${FOLDER}/${h.file_name}`;
    answer = `${FOLDER}/${resultsFileName(h.file_name)}`;
  });

  it("the whole way: file in the folder, taken by the robot, results saved once, folder empty", async () => {
    await startRobot(ds, runId, user);
    expect(lib.files.get(request)).toEqual(fromBase64((await run()).content!));
    expect((await look(1)).read).toEqual([]);
    expect((await run()).robot_state).toBe("waiting");

    lib.files.delete(request);
    await look(2);
    expect(await run()).toMatchObject({ robot_state: "running", robot_started_at: later(2).toISOString() });
    await expect(cancelRobot(ds, runId, { ...user, now: later(3) })).rejects.toThrow("already started");

    put(results());
    const r = await look(10);
    expect(r.read).toEqual([runId]);
    expect(r.created).toHaveLength(5);
    expect(await run()).toMatchObject({ robot_state: "done", robot_finished_at: later(10).toISOString() });
    expect(lib.files.size).toBe(0);
    expect((await look(11)).read).toEqual([]);
  });

  it("no results file from the script: the message is on the run and it can start again", async () => {
    await startRobot(ds, runId, user);
    lib.files.delete(request);
    put("\uFEFFThe script wrote no results file: SAP Logon is not open\r\n");
    expect((await look(2)).read).toEqual([]);
    expect(await run()).toMatchObject({
      robot_state: "failed",
      robot_result: "The script wrote no results file: SAP Logon is not open",
    });
    expect((await ds.repo("parts").get(ids[0]!))!.status).toBe("in_handover");
    await startRobot(ds, runId, user);
    expect([...lib.files.keys()]).toEqual([request]);
  });

  it("cancel takes the file out; one the robot has just taken cannot be cancelled", async () => {
    await startRobot(ds, runId, user);
    await cancelRobot(ds, runId, user);
    expect(lib.files.size).toBe(0);
    expect((await run()).robot_state).toBeNull();

    await startRobot(ds, runId, user);
    lib.files.delete(request);
    await expect(cancelRobot(ds, runId, user)).rejects.toThrow("already started");
    expect((await run()).robot_state).toBe("waiting");
  });

  it("taken back because it did not answer: late results are saved, and block a second start before that", async () => {
    await startRobot(ds, runId, user);
    lib.files.delete(request);
    await cancelRobot(ds, runId, { ...user, now: later(20) });
    put(results());
    await expect(startRobot(ds, runId, user)).rejects.toThrow("Results of this run are already there");
    expect((await look(90)).created).toHaveLength(5);
  });

  it("the file cannot be written, or the folder is missing: the run is not marked", async () => {
    lib.hook = (op) => {
      if (op === "create") throw new SharePointError("CreateFile", 403, "Access denied");
    };
    await expect(startRobot(ds, runId, user)).rejects.toThrow("Access denied");
    lib.hook = (op) => {
      if (op === "list") throw new SharePointError("GetFolderMetadataByPath", 404, "no folder");
    };
    await expect(startRobot(ds, runId, user)).rejects.toThrow("no folder");
    await expect(look(1)).rejects.toThrow("no folder");
    expect((await run()).robot_state ?? null).toBeNull();
    expect(lib.files.size).toBe(0);
  });

  it("the run was changed meanwhile: the file does not stay for the robot", async () => {
    lib.hook = async (op) => {
      if (op !== "create") return;
      const h = await run();
      await ds.repo("handovers").update(runId, { archived_at: now.toISOString() }, h.version);
    };
    await expect(startRobot(ds, runId, user)).rejects.toThrow();
    expect(lib.files.size).toBe(0);
  });

  it("SharePoint is busy, or another window took the results: the next look does it", async () => {
    await startRobot(ds, runId, user);
    lib.files.delete(request);
    put(results());
    for (const status of [503, 404]) {
      lib.hook = (op) => {
        if (op === "read") throw new SharePointError("GetFileContent", status, "x");
      };
      expect((await look(2)).read).toEqual([]);
    }
    lib.hook = undefined;
    expect((await look(3)).created).toHaveLength(5);
  });

  it("C48 only: a run for P50 is refused and nothing gets into the folder", async () => {
    expect(robotTakes("P50", true)).toBe(false);
    expect(robotTakes("P50", false)).toBe(true);
    const h = await run();
    await ds.repo("handovers").update(runId, { sap_system: "P50" }, h.version);
    const r = await startRobotFor(ds, [{ fileName: "f", parts: [{ handover_batch_id: runId }] }], user);
    expect(r.failed[0]!.reason).toMatch(/C48 only/);
    expect(lib.files.size).toBe(0);
  });

  it("no library connected: it is said", async () => {
    const lists = new MemoryListClient();
    const bare = createSharePointDataService(lists, { now: () => now, user: () => user.user });
    await bare.repo("settings").create({ key: "workflow.robot", value: true } as never);
    await bare.repo("settings").create({ key: "workflow.robotWay", value: "FOLDER" } as never);
    await expect(takeRobotResults(bare, user)).rejects.toThrow(/not connected/);
  });
});
