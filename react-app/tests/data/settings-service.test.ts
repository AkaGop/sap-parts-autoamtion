import { beforeEach, describe, expect, it } from "vitest";
import { ConflictError, ValidationError } from "../../src/repositories/errors";
import { MemoryDriver } from "../../src/repositories/local/driver";
import type { DataService } from "../../src/services/data-service";
import { createLocalDataService } from "../../src/services/service-factory";
import { getSetting, loadSettings, resetSetting, saveSetting } from "../../src/services/settings-service";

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
      use_for_max_length: { value: "" },
      moq_use: { value: "rubbish" },
      plant: { value: "0230" },
    },
  });
});

describe("settings service", () => {
  it("returns defaults when nothing is stored, and profile values decoded", async () => {
    const s = await loadSettings(ds);
    expect(s.values["workflow.cancelReasonMin"]).toEqual({ value: 5, invalid: false, isDefault: true });
    expect(s.values["checks.supplierStrict"]!.value).toBe(true);
    expect(s.values["checks.useForMaxLength"]!.value).toBeNull();
    expect(s.values["texts.moqUse"]).toEqual({ value: "NONE", invalid: true, isDefault: false });
    expect(s.values["texts.poTextEn"]!.isDefault).toBe(true);
  });

  it("saves an app setting, survives a reload, and writes the audit log", async () => {
    await saveSetting(ds, "workflow.cancelReasonMin", 12, await loadSettings(ds));
    expect(await getSetting(ds, "workflow.cancelReasonMin")).toBe(12);
    await saveSetting(ds, "workflow.cancelReasonMin", 15, await loadSettings(ds));
    expect(await getSetting(ds, "workflow.cancelReasonMin")).toBe(15);
    const log = await ds.repo("audit").all({ entity: "settings" });
    expect(log.map((l) => l.action).sort()).toEqual(["create", "update"]);
  });

  it("saves a profile setting as Defaults text and keeps the note and other values", async () => {
    await saveSetting(ds, "checks.supplierStrict", false, await loadSettings(ds));
    await saveSetting(ds, "texts.extraLanguages", ["ko", " zh "], await loadSettings(ds));
    const [p] = await ds.repo("sapProfiles").all();
    const v = p!.values as Record<string, { value: string; note?: string }>;
    expect(v.supplier_master_strict).toEqual({ value: "N", note: "keep me" });
    expect(v.extra_desc_languages).toEqual({ value: "KO;ZH" });
    expect(v.plant).toEqual({ value: "0230" });
    expect((await ds.repo("audit").all({ entity: "sapProfiles", action: "update" })).length).toBe(2);
  });

  it("refuses invalid values and saves nothing", async () => {
    const snap = await loadSettings(ds);
    await expect(saveSetting(ds, "checks.allowedMaterialGroups", "3608-3601", snap)).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(saveSetting(ds, "workflow.cancelReasonMin", -1, snap)).rejects.toThrow(/0 to 200/);
    expect(await ds.repo("settings").count()).toBe(0);
  });

  it("detects a parallel edit (stale snapshot)", async () => {
    const stale = await loadSettings(ds);
    await saveSetting(ds, "workflow.cancelReasonMin", 12, stale);
    await expect(saveSetting(ds, "workflow.cancelReasonMin", 15, stale)).rejects.toBeInstanceOf(
      ConflictError,
    );
    await saveSetting(ds, "checks.supplierStrict", false, stale);
    await expect(saveSetting(ds, "texts.moqUse", "PO_TEXT", stale)).rejects.toBeInstanceOf(ConflictError);
  });

  it("reset: app row removed, profile value back to the default text", async () => {
    await saveSetting(ds, "workflow.cancelReasonMin", 12, await loadSettings(ds));
    await saveSetting(ds, "checks.supplierStrict", false, await loadSettings(ds));
    await resetSetting(ds, "workflow.cancelReasonMin", await loadSettings(ds));
    await resetSetting(ds, "checks.supplierStrict", await loadSettings(ds));
    const s = await loadSettings(ds);
    expect(s.values["workflow.cancelReasonMin"]!.isDefault).toBe(true);
    expect(s.values["checks.supplierStrict"]!.value).toBe(true);
  });

  it("an invalid stored app value falls back to the default and is flagged", async () => {
    await ds.repo("settings").create({ key: "checks.similarWords", value: 99 });
    expect((await loadSettings(ds)).values["checks.similarWords"]).toEqual({
      value: 2,
      invalid: true,
      isDefault: false,
    });
  });
});
