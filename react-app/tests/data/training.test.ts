/** M15.4 the training app: the whole way with made-up data, and nothing that SAP or the real app could take. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { loadAppConfig } from "../../src/config/app-config";
import { REQUEST_MAGIC } from "../../src/domain/sap-request";
import { TRAINING_MARK, trainingResults } from "../../src/domain/training";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { buildBackup, restoreBackup } from "../../src/services/backup-service";
import type { DataService } from "../../src/services/data-service";
import { exportMasterList } from "../../src/services/masterlist-service";
import { requestFilesFor } from "../../src/services/sap-export-service";
import { robotOn, startRobot } from "../../src/services/sap-robot-service";
import { createAppDataService, createLocalDataService } from "../../src/services/service-factory";
import { hasTrainingData, resetTraining, simulateSap } from "../../src/services/training-service";
import { buildTrainingData } from "../../tools/training-data";
import { startData } from "../sample/sample-db";

const can = () => true;
const input = { user: "t@x.invalid", can, now: new Date(2026, 11, 23, 10, 0) };
const service = (training: boolean) =>
  createLocalDataService(new MemoryDriver(), { now: () => input.now, user: () => input.user, training });
const reset = (ds: DataService) =>
  resetTraining(
    ds,
    async () => startData(),
    async () => buildTrainingData(),
  );
const ready = async (ds: DataService) =>
  (await ds.repo("parts").all({ status: "ready_for_sap" }))
    .filter((p) => p.sap_system === "P50")
    .map((p) => p.id);

describe("training data", () => {
  it("training/training-data.json is up to date (run npm run training-data)", () => {
    const file = resolve(import.meta.dirname, "../../training/training-data.json");
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(JSON.parse(JSON.stringify(buildTrainingData())));
  });

  it("reset loads everything new, as often as wanted", async () => {
    const ds = service(true);
    expect(await hasTrainingData(ds)).toBe(false);
    await reset(ds);
    const parts = await ds.repo("parts").all();
    expect(await hasTrainingData(ds)).toBe(true);
    const [quote] = await ds.repo("quotes").all({ quote_no: "TR-300" });
    expect(await ds.repo("quoteLines").all({ quote_id: quote!.id })).toHaveLength(5);
    await ds.repo("parts").remove(parts[0]!.id, parts[0]!.version);
    await reset(ds);
    expect((await ds.repo("parts").all()).map((p) => p.id)).toEqual(parts.map((p) => p.id));
  });

  it("without its files nothing is deleted; the real app refuses it", async () => {
    const ds = service(true);
    await reset(ds);
    const gone = async () => Promise.reject(new Error("offline"));
    await expect(resetTraining(ds, async () => startData(), gone)).rejects.toThrow("offline");
    expect(await hasTrainingData(ds)).toBe(true);
    await expect(reset(service(false))).rejects.toThrow(/only possible in the training app/);
    await expect(simulateSap(service(false), "HO-1", input)).rejects.toThrow(
      /only possible in the training app/,
    );
  });
});

describe("the whole way in training", () => {
  it("a text file SAP cannot take, played results, and the refused part goes through the second time", async () => {
    const ds = service(true);
    await reset(ds);
    const [one] = await ready(ds);
    // three parts to send: two more like the first
    const p = (await ds.repo("parts").get(one!))!;
    const system = ["id", "version", "created_at", "created_by", "modified_at", "modified_by"];
    const rest = Object.fromEntries(Object.entries(p).filter(([k]) => !system.includes(k)));
    for (const n of ["A-77", "B-88"])
      await ds
        .repo("parts")
        .create({ ...rest, mfr_part_no: n, desc_en: `Valve ${n}`, desc_de: `Ventil ${n}` } as never);
    const ids = await ready(ds);
    const { files, failed } = await requestFilesFor(ds, ids, input);
    expect(failed).toEqual([]);
    const text = new TextDecoder().decode(files[0]!.bytes);
    expect(text.split("\r\n")[0]).toBe(TRAINING_MARK);
    expect(text.split("\r\n")[1]).toContain(REQUEST_MAGIC); // the script reads only a first line with this

    const [run] = await ds.repo("handovers").all();
    const r = await simulateSap(ds, run!.id, input);
    expect(r.problems).toEqual([]);
    expect([r.created.length, r.failed.length]).toEqual([ids.length - 1, 1]);
    const created = await Promise.all(r.created.map((id) => ds.repo("parts").get(id)));
    for (const c of created)
      expect(c).toMatchObject({ status: "created", sap_matnr: expect.stringMatching(/^999\d{4}$/) });
    expect(created.filter((c) => /please check/i.test(c!.sap_message ?? ""))).toHaveLength(1);
    await expect(simulateSap(ds, run!.id, input)).rejects.toThrow(/No part of this run/);

    const later = { ...input, now: new Date(2026, 11, 23, 11, 0) };
    await requestFilesFor(ds, r.failed, later);
    const second = (await ds.repo("handovers").all()).find((h) => h.id !== run!.id)!;
    expect((await simulateSap(ds, second.id, later)).created).toEqual(r.failed);
  });

  it("one part is always created; two parts: one is refused", () => {
    const statuses = (n: number) =>
      trainingResults(
        Array.from({ length: n }, (_, i) => ({ id: `P${i}` })),
        ["6000001", "9990005", "x"],
        input.now,
      )
        .split("\r\n")
        .slice(2, -1)
        .map((l) => l.split("\t"))
        .map((c) => [c[3], c[7]]);
    expect(statuses(1)).toEqual([["9990006", "OK"]]);
    expect(statuses(2)).toEqual([
      ["9990006", "OK"],
      ["", "ERROR"],
    ]);
    expect(statuses(3).map((s) => s[1])).toEqual(["OK", "PARTIAL", "ERROR"]);
  });
});

describe("nothing leaves the training app", () => {
  it("no robot, and exports say that they are training", async () => {
    const ds = service(true);
    await reset(ds);
    expect(ds.flows).toBe(false);
    expect(await robotOn(ds)).toBe(false);
    await expect(startRobot(ds, "HO-1", input)).rejects.toThrow(/SAP robot/);
    expect((await exportMasterList(ds, input.now)).fileName).toMatch(/^TRAINING_/);
  });

  it("its backup cannot be restored in the real app", async () => {
    const ds = service(true);
    await reset(ds);
    const backup = await buildBackup(ds, input.user, input.now);
    const real = service(false);
    await expect(restoreBackup(real, backup)).rejects.toThrow(/from the training app/);
    expect(await real.repo("parts").count()).toBe(0);
    await restoreBackup(ds, backup);
    const own = await buildBackup(real, input.user, input.now);
    expect(own.training).toBeUndefined();
  });

  it("training never runs on SharePoint", () => {
    expect(() => loadAppConfig({ APP_TRAINING: "true", APP_DATA_BACKEND: "sharepoint" })).toThrow(
      /APP_TRAINING/,
    );
    const config = loadAppConfig({ APP_TRAINING: "true" });
    expect(config).toMatchObject({ backend: "local", training: true });
    expect(createAppDataService(config, { user: () => "x", can }).training).toBe(true);
    expect(loadAppConfig({}).training).toBe(false);
  });
});
