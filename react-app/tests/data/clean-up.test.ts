/** Settings > Data > Clean up (2026-12-22): parts without a quote go, created parts and parts of a quote stay. */
import { beforeEach, describe, expect, it } from "vitest";
import { MemoryDriver } from "../../src/repositories/local/driver";
import type { DataService } from "../../src/services/data-service";
import { createLocalDataService } from "../../src/services/service-factory";
import { cleanUpParts, partsWithoutQuote } from "../../src/services/work-data-service";
import { newPart } from "../sample/new-part";

const all = () => true;
let ds: DataService;
beforeEach(() => {
  ds = createLocalDataService(new MemoryDriver(), {
    now: () => new Date("2026-12-22T10:00:00Z"),
    user: () => "kelly@x.invalid",
  });
});

const part = async (more: Record<string, unknown>) => {
  const p = await newPart(ds, { desc_en: "part", sap_system: "C48" });
  return ds.repo("parts").update(p.id, more as never, p.version);
};

describe("clean up parts without a quote", () => {
  it("deletes parts whose quote is gone or that have none, also from their SAP run; the rest stays", async () => {
    const q = await ds.repo("quotes").create({ file_name: "a.pdf", kind: "pdf", line_count: 0 } as never);
    const ofQuote = await part({ quote_id: q.id });
    const gone = await part({ quote_id: "Q-gone", status: "in_handover" });
    const none = await part({});
    const created = await part({ quote_id: "Q-gone", status: "created", sap_matnr: "6025003" });
    await ds.repo("handovers").create({
      sap_system: "C48",
      part_ids: [gone.id],
      file_name: "SAP_request.txt",
      exported_by: "kelly@x.invalid",
      exported_at: "2026-12-22T09:00:00Z",
    } as never);
    expect((await partsWithoutQuote(ds)).map((p) => p.id).sort()).toEqual([gone.id, none.id].sort());

    await expect(cleanUpParts(ds, (r) => r !== "settings.edit")).rejects.toThrow(/settings.edit/);
    expect(await cleanUpParts(ds, all)).toBe(2);
    expect((await ds.repo("parts").all()).map((p) => p.id).sort()).toEqual([ofQuote.id, created.id].sort());
    expect(await ds.repo("handovers").count()).toBe(0);
    expect(await partsWithoutQuote(ds)).toEqual([]);
    expect(await cleanUpParts(ds, all)).toBe(0);
  });
});
