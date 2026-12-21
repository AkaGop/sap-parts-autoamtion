import { beforeEach, describe, expect, it } from "vitest";
import { NO_RULES } from "../../src/domain/part-checks";
import { toForm } from "../../src/domain/part-form";
import type { RecordOf } from "../../src/domain/types";
import { MemoryDriver } from "../../src/repositories/local/driver";
import type { DataService } from "../../src/services/data-service";
import { savePartForm } from "../../src/services/parts-service";
import { createLocalDataService } from "../../src/services/service-factory";
import { partErrors, runAction, submitMany } from "../../src/services/workflow-service";
import { newPart } from "../sample/new-part";

let ds: DataService;
const all = () => true;
const NOW = new Date("2026-12-02T10:00:00Z");
const base = { can: all, user: "kelly@x.invalid", rules: NO_RULES, now: NOW };
const COMPLETE = {
  desc_de: "Sensor",
  base_uom: "PC",
  material_group: "3606",
  class_name: "ECL_B_12345678",
  mfr_part_no: "A-1",
  manufacturer_no: "100001",
  country_origin: "DE",
  reorder_point: "1",
  planned_deliv_time: "5",
  price: "10",
};

beforeEach(async () => {
  ds = createLocalDataService(new MemoryDriver(), { now: () => NOW, user: () => "kelly@x.invalid" });
  await ds.repo("sapProfiles").create({ name: "HTB3 / 0230", plant: "0230", values: {} } as never);
});
async function completePart(): Promise<RecordOf<"parts">> {
  const p = await newPart(ds, { desc_en: "Sensor", sap_system: "P50" });
  return savePartForm(ds, p, { ...toForm(p as never), ...COMPLETE });
}
describe("workflow service", () => {
  it("submit is refused while checks fail, a complete part is Ready for SAP at once", async () => {
    const p = await newPart(ds, { desc_en: "Sensor", sap_system: "P50" });
    expect(partErrors(p, NO_RULES)).toBeGreaterThan(0);
    await expect(runAction(ds, p, "submit", base)).rejects.toThrow(/check error/);
    const c = await completePart();
    expect(partErrors(c, NO_RULES)).toBe(0);
    const s = await runAction(ds, c, "submit", base);
    expect(s).toMatchObject({
      status: "ready_for_sap",
      submitted_by: "kelly@x.invalid",
      submitted_at: NOW.toISOString(),
    });
    const audit = await ds.repo("audit").all({ action: "transition" } as never);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ record_id: c.id, summary: "submit: to_fill -> ready_for_sap" });
  });

  it("Change this part: goes to To fill without a reason, the old SAP message is gone when saved again", async () => {
    const s = await runAction(ds, await completePart(), "submit", base);
    const failed = await ds.repo("parts").update(s.id, { sap_message: "No class" } as never, s.version);
    const b = await runAction(ds, failed, "send_back", base);
    expect(b.status).toBe("to_fill");
    expect(await runAction(ds, b, "submit", base)).toMatchObject({
      status: "ready_for_sap",
      sap_message: null,
    });
  });

  it("cancel with a reason (even with check errors), reopen; Created parts cannot be cancelled", async () => {
    const p = await newPart(ds, { desc_en: "Sensor", sap_system: "P50" });
    const c = await runAction(ds, p, "cancel", { ...base, reason: "duplicate of SP-2026-00001" });
    expect(c).toMatchObject({
      status: "cancelled",
      cancel_reason: "duplicate of SP-2026-00001",
      cancelled_by: "kelly@x.invalid",
    });
    await expect(savePartForm(ds, c, { ...toForm(c as never), remarks: "x" })).rejects.toThrow(
      /cannot be edited/,
    );
    const r = await runAction(ds, c, "reopen", base);
    expect(r).toMatchObject({ status: "to_fill", cancel_reason: null });
    const done = await ds.repo("parts").update(r.id, { status: "created" } as never, r.version);
    await expect(runAction(ds, done, "cancel", { ...base, reason: "too late now" })).rejects.toThrow(
      /not possible/,
    );
  });

  it("an old version is refused (someone else changed the part)", async () => {
    const c = await completePart();
    await runAction(ds, c, "submit", base);
    await expect(runAction(ds, c, "cancel", { ...base, reason: "parallel edit" })).rejects.toThrow();
  });

  it("admin correction of a created part: right + reason, logged", async () => {
    const c = await completePart();
    const done = await ds.repo("parts").update(c.id, { status: "created" } as never, c.version);
    const form = { ...toForm(done as never), price: "12" };
    await expect(savePartForm(ds, done, form)).rejects.toThrow(/cannot be edited/);
    await expect(savePartForm(ds, done, form, {}, { reason: "SAP price", can: () => false })).rejects.toThrow(
      /admin_correct/,
    );
    await expect(savePartForm(ds, done, form, {}, { reason: "x", can: all })).rejects.toThrow(/reason/);
    const fixed = await savePartForm(ds, done, form, {}, { reason: "price changed in SAP", can: all });
    expect(fixed).toMatchObject({ status: "created", price: 12 });
    const log = await ds.repo("audit").all({ record_id: c.id } as never);
    expect(
      log.some((l) => l.summary?.startsWith("Admin correction of a created part (price changed in SAP)")),
    ).toBe(true);
  });
});

describe("submit several parts", () => {
  it("submits the complete parts; incomplete ones stay in To fill with the reason", async () => {
    const a = await completePart();
    const b = await completePart();
    const half = await newPart(ds, { desc_en: "Valve", sap_system: "P50" });
    const r = await submitMany(ds, [a, half, b], base);
    expect(r.submitted.map((p) => [p.id, p.status])).toEqual([
      [a.id, "ready_for_sap"],
      [b.id, "ready_for_sap"],
    ]);
    expect(r.kept).toHaveLength(1);
    expect(r.kept[0]!.part.id).toBe(half.id);
    expect(r.kept[0]!.reason).toMatch(/^\d+ field\(s\) missing: Description DE, Base unit of measure/);
    expect((await ds.repo("parts").get(half.id))!.status).toBe("to_fill");
  });

  it("keeps parts that are not in To fill, and a part changed meanwhile", async () => {
    const a = await completePart();
    const done = await runAction(ds, await completePart(), "submit", base);
    await ds.repo("parts").update(a.id, { remarks: "changed by someone else" } as never, a.version);
    const r = await submitMany(ds, [done, a], base);
    expect(r.submitted).toEqual([]);
    expect(r.kept.map((k) => k.reason)[0]).toBe("not in To fill");
    expect(r.kept[1]!.part.id).toBe(a.id);
  });
});
