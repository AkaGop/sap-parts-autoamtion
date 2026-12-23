import { beforeEach, describe, expect, it } from "vitest";
import { ConflictError, ValidationError } from "../../src/repositories/errors";
import { MemoryDriver } from "../../src/repositories/local/driver";
import type { DataService } from "../../src/services/data-service";
import { createLocalDataService } from "../../src/services/service-factory";
import { getSetting, loadSettings, saveSetting } from "../../src/services/settings-service";

let ds: DataService;
beforeEach(async () => {
  ds = createLocalDataService(new MemoryDriver(), {
    now: () => new Date("2026-12-02T10:00:00Z"),
    user: () => "a@x.invalid",
  });
  await ds.repo("sapProfiles").create({
    name: "HTB3 / 0230",
    plant: "0230",
    values: {
      supplier_master_strict: { value: "Y", note: "keep me" },
      master_list_systems: { value: "rubbish" },
      plant: { value: "0230" },
    },
  });
});

describe("settings service", () => {
  it("returns defaults when nothing is stored, and profile values decoded", async () => {
    const s = await loadSettings(ds);
    expect(s.values["workflow.fillIn"]).toEqual({ value: "APP", invalid: false, isDefault: true });
    expect(s.values["checks.supplierStrict"]!.value).toBe(true);
    expect(s.values["masterList.systems"]).toEqual({ value: ["P50"], invalid: true, isDefault: false });
    expect(s.values["export.allowedSystems"]!.isDefault).toBe(true);
  });

  it("saves an app setting, survives a reload, and writes the audit log", async () => {
    await saveSetting(ds, "workflow.fillIn", "EXCEL", await loadSettings(ds));
    expect(await getSetting(ds, "workflow.fillIn")).toBe("EXCEL");
    await saveSetting(ds, "workflow.fillIn", "APP", await loadSettings(ds));
    expect(await getSetting(ds, "workflow.fillIn")).toBe("APP");
    const log = await ds.repo("audit").all({ entity: "settings" });
    expect(log.map((l) => l.action).sort()).toEqual(["create", "update"]);
  });

  it("saves a profile setting as Defaults text and keeps the note and other values", async () => {
    await saveSetting(ds, "checks.supplierStrict", false, await loadSettings(ds));
    await saveSetting(ds, "masterList.systems", ["C48", "P50"], await loadSettings(ds));
    const [p] = await ds.repo("sapProfiles").all();
    const v = p!.values as Record<string, { value: string; note?: string }>;
    expect(v.supplier_master_strict).toEqual({ value: "N", note: "keep me" });
    expect(v.master_list_systems).toEqual({ value: "C48;P50" });
    expect(v.plant).toEqual({ value: "0230" });
    expect((await ds.repo("audit").all({ entity: "sapProfiles", action: "update" })).length).toBe(2);
  });

  it("refuses invalid values and saves nothing", async () => {
    const snap = await loadSettings(ds);
    await expect(saveSetting(ds, "masterList.systems", [], snap)).rejects.toBeInstanceOf(ValidationError);
    await expect(saveSetting(ds, "workflow.fillIn", "PAPER", snap)).rejects.toThrow(/one of/);
    expect(await ds.repo("settings").count()).toBe(0);
  });

  it("detects a parallel edit (stale snapshot)", async () => {
    const stale = await loadSettings(ds);
    await saveSetting(ds, "workflow.fillIn", "EXCEL", stale);
    await expect(saveSetting(ds, "workflow.fillIn", "APP", stale)).rejects.toBeInstanceOf(ConflictError);
    await saveSetting(ds, "checks.supplierStrict", false, stale);
    await expect(saveSetting(ds, "masterList.systems", ["C48"], stale)).rejects.toBeInstanceOf(ConflictError);
  });

  it("an invalid stored app value falls back to the default and is flagged", async () => {
    await ds.repo("settings").create({ key: "workflow.robot", value: 99 });
    expect((await loadSettings(ds)).values["workflow.robot"]).toEqual({
      value: false,
      invalid: true,
      isDefault: false,
    });
  });
});
