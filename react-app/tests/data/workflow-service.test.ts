import { beforeEach, describe, expect, it } from "vitest";
import { NO_RULES } from "../../src/domain/part-checks";
import { toForm } from "../../src/domain/part-form";
import type { RecordOf } from "../../src/domain/types";
import { ValidationError } from "../../src/repositories/errors";
import { MemoryDriver } from "../../src/repositories/local/driver";
import type { DataService } from "../../src/services/data-service";
import { createPart, savePartForm } from "../../src/services/parts-service";
import { saveSetting, loadSettings } from "../../src/services/settings-service";
import { createLocalDataService } from "../../src/services/service-factory";
import { partErrors, runAction } from "../../src/services/workflow-service";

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
  const p = await createPart(ds, { desc_en: "Sensor", sap_system: "P50" });
  return savePartForm(ds, p, { ...toForm(p as never), ...COMPLETE });
}
async function setApproval(on: boolean) {
  await saveSetting(ds, "workflow.approval", on, await loadSettings(ds));
}

describe("workflow service", () => {
  it("submit is refused while checks fail, allowed when complete (approval off -> Ready for SAP)", async () => {
    const p = await createPart(ds, { desc_en: "Sensor", sap_system: "P50" });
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

  it("approval on: submit -> Ready for check -> approve -> Ready for SAP", async () => {
    await setApproval(true);
    const s = await runAction(ds, await completePart(), "submit", base);
    expect(s.status).toBe("ready_for_check");
    await expect(runAction(ds, s, "approve", { ...base, can: (p) => p !== "parts.approve" })).rejects.toThrow(
      /parts\.approve/,
    );
    const a = await runAction(ds, s, "approve", { ...base, user: "manager@x.invalid" });
    expect(a).toMatchObject({ status: "ready_for_sap", approved_by: "manager@x.invalid" });
  });

  it("send back needs a reason, goes to To fill and notes it in the remarks", async () => {
    const s = await runAction(ds, await completePart(), "submit", base);
    await expect(runAction(ds, s, "send_back", { ...base, reason: "no" })).rejects.toThrow(ValidationError);
    const b = await runAction(ds, s, "send_back", { ...base, reason: "wrong   class, check again" });
    expect(b.status).toBe("to_fill");
    expect(b.remarks).toBe("2026-12-02 kelly@x.invalid: sent back - wrong class, check again");
  });

  it("cancel with a reason (even with check errors), reopen; Created parts cannot be cancelled", async () => {
    const p = await createPart(ds, { desc_en: "Sensor", sap_system: "P50" });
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
