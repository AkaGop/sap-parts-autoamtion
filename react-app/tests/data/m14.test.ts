/** M14: fixed values, machine manufacturers as a list, no Korean, reorder point = MOQ, no ids (decisions 123 and 124). */
import { beforeEach, describe, expect, it } from "vitest";
import { NO_RULES } from "../../src/domain/part-checks";
import { toForm } from "../../src/domain/part-form";
import { quoteName } from "../../src/domain/quote-name";
import { checkPartFields, REQUIRED_FIELDS, withReorderPoint } from "../../src/domain/reorder-point";
import { unesc } from "../../src/domain/sap-request";
import type { RecordOf } from "../../src/domain/types";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { ensureSeeded } from "../../src/seed/load-seed";
import type { DataService } from "../../src/services/data-service";
import { exportList } from "../../src/services/export-service";
import { previewImport } from "../../src/services/import-service";
import { listMaster, takeOverMachineNames } from "../../src/services/masterlist-service";
import { savePartForm } from "../../src/services/parts-service";
import { saveRef } from "../../src/services/reference-service";
import { exportForSap } from "../../src/services/sap-export-service";
import { enterSapNumber } from "../../src/services/sap-results-service";
import { createLocalDataService } from "../../src/services/service-factory";
import { runAction } from "../../src/services/workflow-service";
import { readyParts, sampleSeed } from "../sample/sample-db";

const today = new Date(2026, 11, 23, 9);
const user = { user: "kelly@x.invalid", can: () => true, now: today };
let ds: DataService;
let ready: RecordOf<"parts">[];
beforeEach(async () => {
  ds = createLocalDataService(new MemoryDriver(), { now: () => today, user: () => user.user });
  await ensureSeeded(ds, async () => sampleSeed());
  ready = await readyParts(ds, "P50");
});
const toSap = async (ids: string[]) =>
  new TextDecoder().decode((await exportForSap(ds, { system: "P50", partIds: ids, ...user })).bytes);

describe("the text file for SAP", () => {
  it("has the description in English and German, no Korean (decision 123)", async () => {
    // the SAP profile of the site still says KO
    const profile = (await ds.repo("sapProfiles").all())[0]!;
    expect(JSON.stringify(profile.values)).toContain('"KO"');
    const text = await toSap([ready[0]!.id]);
    const languages = text
      .split("\r\n")
      .map((l) => l.split("\t"))
      .filter((c) => c[0] === "desc")
      .map((c) => unesc(c[1]!));
    expect(languages).toEqual(["DE"]); // English is on the first screen
  });

  it("the reorder point is the MOQ, also for a part filled before the decision (decision 123)", async () => {
    const p = await ds.repo("parts").update(ready[0]!.id, { moq: 7, reorder_point: 3 }, ready[0]!.version);
    const text = await toSap([p.id]);
    const line = text.split("\r\n").find((l) => /MINBE/.test(l))!;
    expect(line.split("\t")).toContain("7");
    expect(await ds.repo("parts").get(p.id)).toMatchObject({ status: "in_handover", reorder_point: 7 });
  });
});

describe("reorder point = MOQ", () => {
  it("saving a new MOQ moves the reorder point; the admin correction of a created part does not", async () => {
    const p = (await ds.repo("parts").all({ status: "to_fill" }))[0]!;
    expect(await savePartForm(ds, p, { ...toForm(p), moq: "4" }, {})).toMatchObject({
      moq: 4,
      reorder_point: 4,
    });
    const made = { status: "created", moq: 4, reorder_point: 1 };
    expect(withReorderPoint(made)).toBe(made);
    expect(withReorderPoint({ status: "to_fill", moq: null, reorder_point: 1 }).reorder_point).toBeNull();
  });

  it("a missing or wrong MOQ is said once, at the MOQ", () => {
    const at = (moq: unknown) =>
      checkPartFields({ moq, reorder_point: 1 }, { ...NO_RULES, moqRequired: true })
        .issues.filter((i) => /moq|reorder/i.test(i.field + i.message))
        .map((i) => [i.field, i.code]);
    expect(at("")).toEqual([["moq", "required"]]);
    expect(at("-1")).toEqual([["moq", "negative"]]);
    expect(at("x")).toEqual([["moq", "not_number"]]);
    expect(at("0")).toEqual([]);
    expect(REQUIRED_FIELDS).toContain("moq");
    expect(REQUIRED_FIELDS).not.toContain("reorder_point");
  });
});

describe("machine manufacturers", () => {
  const manufacturer = async (part: RecordOf<"parts">, sapNo: string) => {
    const p = await ds.repo("parts").update(part.id, { use_for: "HIRATA" }, part.version);
    await exportForSap(ds, { system: "P50", partIds: [p.id], ...user });
    await enterSapNumber(ds, p.id, sapNo, user);
    return (await listMaster(ds)).find((r) => r.sap_matnr === sapNo)!.machine_manufacturer;
  };

  it("while the list is empty the names of before count; after that only the list", async () => {
    expect(await manufacturer(ready[0]!, "6011111")).toBe("Hirata");
    await saveRef(ds, "machineNames", { use_for: "hirata", manufacturer: "Hirata Corp" });
    expect(await manufacturer(ready[1]!, "6011112")).toBe("Hirata Corp");
  });

  it("taking over the names can be repeated and keeps what is there", async () => {
    await saveRef(ds, "machineNames", { use_for: "TCM", manufacturer: "Own name" });
    expect(await takeOverMachineNames(ds)).toBe(4);
    expect(await takeOverMachineNames(ds)).toBe(0);
    const rows = await ds.repo("machineNames").all();
    expect(rows.find((r) => r.use_for === "TCM")!.manufacturer).toBe("Own name");
    expect(rows).toHaveLength(5);
    // out to Excel and in again: nothing changes
    const out = await exportList(ds, "machineNames");
    const p = await previewImport(ds, "machineNames", { name: out.fileName, bytes: out.bytes });
    expect(p).toMatchObject({ added: [], changed: [], removed: [], problems: [], unchanged: 5 });
  });

  it("signs that would break the master list text are refused", async () => {
    await expect(saveRef(ds, "machineNames", { use_for: "A=B", manufacturer: "C" })).rejects.toThrow();
    await expect(saveRef(ds, "machineNames", { use_for: "A", manufacturer: "C;D" })).rejects.toThrow();
  });
});

describe("small changes", () => {
  it("a part can be cancelled without a reason (decision 123)", async () => {
    const c = await runAction(ds, ready[0]!, "cancel", { ...user, rules: NO_RULES, reason: "  " });
    expect(c).toMatchObject({ status: "cancelled", cancel_reason: null, cancelled_by: user.user });
  });

  it("a quote is named by supplier and quote number, else by the file, never by its id", () => {
    const q = { id: "Q-2026-118", supplier_name: "Stepan GmbH", quote_no: "16621-1", file_name: "a.pdf" };
    expect(quoteName(q)).toBe("Stepan GmbH \u00b7 16621-1");
    expect(quoteName({ ...q, quote_no: null })).toBe("Stepan GmbH \u00b7 a.pdf");
    expect(quoteName({ file_name: "a.pdf" })).toBe("a.pdf");
  });
});
