/**
 * M9.8 (decisions 92 to 94): one way of working, quotes go to the archive, the app starts empty and
 * "Delete all parts and quotes" keeps everything else.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { beforeEach, describe, expect, it } from "vitest";
import { quoteStage } from "../../src/domain/quote-stage";
import { SETTINGS } from "../../src/domain/settings-registry";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { ensureSeeded } from "../../src/seed/load-seed";
import type { DataService } from "../../src/services/data-service";
import {
  archiveQuote,
  createPartsFromQuote,
  isArchived,
  listQuotes,
  quoteLines,
  readQuoteFile,
  restoreQuote,
  takeQuotes,
  type Quote,
} from "../../src/services/quote-service";
import { createLocalDataService } from "../../src/services/service-factory";
import { loadSettings } from "../../src/services/settings-service";
import { deleteWorkData } from "../../src/services/work-data-service";
import { sampleSeed, startData } from "../sample/sample-db";

const today = new Date(2026, 11, 15, 9, 30);
const all = () => true;
const input = { can: all, user: "kelly@x.invalid", now: today };
let ds: DataService;

beforeEach(async () => {
  ds = createLocalDataService(new MemoryDriver(), { now: () => today, user: () => "kelly@x.invalid" });
  await ensureSeeded(ds, async () => startData());
});

async function takeStepan(): Promise<Quote> {
  const name = "Stepan offer 16621-1.pdf";
  const bytes = new Uint8Array(readFileSync(resolve(import.meta.dirname, "../../../samples/quotes", name)));
  const read = await readQuoteFile({ name, bytes }, { pdfjs: { getDocument } as never, today });
  return (await takeQuotes(ds, read, all, today)).quotes[0]!;
}

describe("start and delete", () => {
  it("starts without parts and quotes, with the reference data", async () => {
    expect(await ds.repo("parts").count()).toBe(0);
    expect(await ds.repo("quotes").count()).toBe(0);
    expect(await ds.repo("classes").count()).toBe(289);
  });

  it("deletes parts, quotes, files and their master list rows; everything else stays", async () => {
    ds = createLocalDataService(new MemoryDriver(), { now: () => today, user: () => "kelly@x.invalid" });
    await ensureSeeded(ds, async () => sampleSeed());
    await takeStepan();
    const parts = await ds.repo("parts").count();
    const one = (await ds.repo("parts").all())[0]!;
    await ds.repo("masterList").create({ sap_matnr: "1", part_id: one.id } as never);
    await ds.repo("masterList").create({ sap_matnr: "2" } as never);
    const keep = ["classes", "suppliers", "glossary", "toolLines", "roles", "users", "settings"] as const;
    const before = await Promise.all(keep.map((k) => ds.repo(k).count()));

    await expect(deleteWorkData(ds, () => false)).rejects.toThrow(/right/);
    expect(await ds.repo("parts").count()).toBe(parts);
    expect(await deleteWorkData(ds, all)).toEqual({ parts, quotes: 1 });
    for (const k of ["parts", "quotes", "quoteLines", "handovers", "attachments"] as const)
      expect(await ds.repo(k).count(), k).toBe(0);
    expect((await ds.repo("masterList").all()).map((m) => m.sap_matnr)).toEqual(["2"]);
    expect(await Promise.all(keep.map((k) => ds.repo(k).count()))).toEqual(before);
  });
});

describe("archive", () => {
  it("a quote goes to the archive and comes back, with its lines and parts; both are logged", async () => {
    const q = await takeStepan();
    const lines = await quoteLines(ds, q.id);
    const made = await createPartsFromQuote(ds, q.id, [lines[0]!.id], {
      sapSystem: "C48",
      user: "kelly",
      can: all,
    });
    expect(made.created).toHaveLength(1);
    await expect(archiveQuote(ds, q, { ...input, can: () => false })).rejects.toThrow(/right/);
    const cur = (await listQuotes(ds))[0]!;
    const a = await archiveQuote(ds, cur, input);
    expect(a).toMatchObject({ archived_at: today.toISOString(), archived_by: "kelly@x.invalid" });
    expect(await quoteLines(ds, q.id)).toHaveLength(lines.length);
    expect(await ds.repo("parts").count()).toBe(1);

    // the same PDF again: the archived quote is found, no second one
    const again = await takeStepan();
    expect(again.id).toBe(q.id);
    expect(isArchived(again)).toBe(true);
    const back = await restoreQuote(ds, again, input);
    expect(isArchived(back)).toBe(false);
    expect(await ds.repo("quotes").count()).toBe(1);
    const log = await ds.repo("audit").all({ record_id: q.id } as never);
    expect(log.filter((l) => JSON.stringify(l.changes ?? "").includes("archived_at"))).toHaveLength(2);
  });

  it("a quote is done when every part is in SAP; a part on the way is not", () => {
    const p = (status: string, sap_message?: string) => ({ id: status, status, sap_message });
    expect(quoteStage([p("created"), p("ready_for_sap", "Already in SAP: 6011111")]).done).toBe(true);
    expect(quoteStage([p("created"), p("in_handover")]).done).toBe(false);
    expect(quoteStage([]).done).toBe(false);
  });
});

describe("data from before M9.8", () => {
  it("stored switches of the old workflow do no harm", async () => {
    for (const key of ["workflow.approval", "workflow.toFillExcel", "export.fileName"])
      await ds.repo("settings").create({ key, value: true } as never);
    const snap = await loadSettings(ds);
    expect(SETTINGS.map((s) => s.key)).not.toContain("workflow.approval");
    expect(snap.values["workflow.cancelReasonMin"]).toBeDefined();
  });
});
