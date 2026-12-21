/** M5.2: which parts may go into a text file, and the SAP defaults written into it (decisions 64, 76 and 92). */
import { beforeEach, describe, expect, it } from "vitest";
import { defaultsRows, exportProblem } from "../../src/domain/sap-export";
import { ValidationError } from "../../src/repositories/errors";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { ensureSeeded } from "../../src/seed/load-seed";
import type { DataService } from "../../src/services/data-service";
import { exportForSap, sentFile } from "../../src/services/sap-export-service";
import { createLocalDataService } from "../../src/services/service-factory";
import { loadSettings, saveSetting } from "../../src/services/settings-service";
import { readyParts, sampleSeed } from "../sample/sample-db";

const today = new Date(2026, 11, 2, 12);
const all = () => true;
let ds: DataService;
beforeEach(async () => {
  ds = createLocalDataService(new MemoryDriver(), { now: () => today, user: () => "kelly@x.invalid" });
  await ensureSeeded(ds, async () => sampleSeed());
});

describe("text file rules", () => {
  it("refuses parts of another status or system", () => {
    const p = { id: "SP-1", status: "ready_for_sap", sap_system: "P50", desc_en: "Gear motor" };
    expect(exportProblem(p, "P50", [])).toBe("");
    expect(exportProblem({ ...p, status: "to_fill" }, "P50", [])).toMatch(/"Gear motor"/);
    expect(exportProblem(p, "C48", [])).toMatch(/P50.*C48/);
    expect(exportProblem(p, "C48", [])).not.toMatch(/SP-1/);
    expect(exportProblem(p, "P50", ["C48"])).toMatch(/P50 is not allowed/);
  });

  it("takes the defaults of the SAP profile, with the system of the file as allowed_systems", () => {
    const rows = defaultsRows(
      { plant: { value: "0230", note: "Org" }, master_list_systems: { value: ["P50", "C48"] } },
      "C48",
    );
    expect(rows.slice(0, 2)).toEqual([
      { setting: "plant", value: "0230", note: "Org" },
      { setting: "master_list_systems", value: "P50, C48", note: "" },
    ]);
    expect(rows[2]).toMatchObject({ setting: "allowed_systems", value: "C48" });
  });
});

describe("text file for SAP", () => {
  it("keeps the file and moves the parts to Sent to SAP", async () => {
    const ids = (await readyParts(ds, "P50")).map((p) => p.id);
    expect(ids).toHaveLength(2);
    const res = await exportForSap(ds, {
      system: "P50",
      partIds: ids,
      user: "kelly@x.invalid",
      can: all,
      now: today,
    });
    for (const id of ids) {
      const p = (await ds.repo("parts").get(id))!;
      expect(p.status).toBe("in_handover");
      expect(await sentFile(ds, p)).toMatchObject({ name: res.fileName, bytes: res.bytes });
    }
    const audit = await ds.repo("audit").all({ record_id: ids[0]! } as never);
    expect(audit.some((a) => a.action === "transition" && /Sent to SAP/.test(a.summary ?? ""))).toBe(true);
  });

  it("refuses without the right, a wrong system or a not allowed system; nothing changes", async () => {
    const parts = await readyParts(ds, "P50");
    const base = { system: "P50" as const, partIds: parts.map((p) => p.id), user: "u", now: today };
    await expect(exportForSap(ds, { ...base, can: () => false })).rejects.toThrow(/do not have the right/);
    await expect(exportForSap(ds, { ...base, system: "C48", can: all })).rejects.toThrow(/P50.*C48/);
    await saveSetting(ds, "export.allowedSystems", ["C48"], await loadSettings(ds));
    const err = await exportForSap(ds, { ...base, can: all }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ValidationError);
    expect(String((err as Error).message)).toMatch(/P50 is not allowed/);
    expect(await ds.repo("handovers").count()).toBe(0);
    expect((await ds.repo("parts").get(parts[0]!.id))!.status).toBe("ready_for_sap");
  });
});
