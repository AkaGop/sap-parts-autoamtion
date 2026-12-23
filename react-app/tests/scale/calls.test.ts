/**
 * How often the app asks SharePoint, and how many of these calls wait for the one before. Every call takes about a
 * third of a second in Power Apps, so the calls in a row are what a person waits for.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { LibraryFiles } from "../../src/repositories/sharepoint/library-files";
import { MemoryListClient } from "../../src/repositories/sharepoint/list-client";
import type { DataService } from "../../src/services/data-service";
import { startLibrary } from "../../src/services/library-service";
import { deleteQuote } from "../../src/services/quote-service";
import { requestFilesFor } from "../../src/services/sap-export-service";
import { createSharePointDataService } from "../../src/services/service-factory";
import { sampleSeed } from "../sample/sample-db";
import { MemoryLibrary } from "../helpers/memory-library";

const N = 10;
const now = new Date("2026-12-23T16:00:00Z");
const input = { user: "k@x.invalid", can: () => true, now };
let ds: DataService;
let calls: { all: number; inARow: number; atOnce: number };

/** Calls made at the same time are answered together: each answer is one step a person waits for. */
function count(...clients: { hook?: () => Promise<void> }[]) {
  calls = { all: 0, inARow: 0, atOnce: 0 };
  let waiting: (() => void)[] = [];
  const hook = () =>
    new Promise<void>((done) => {
      calls.all++;
      if (!waiting.length)
        setTimeout(() => {
          calls.inARow++;
          calls.atOnce = Math.max(calls.atOnce, waiting.length);
          const now = waiting;
          waiting = [];
          now.forEach((f) => f());
        }, 0);
      waiting.push(done);
    });
  for (const c of clients) c.hook = hook;
}

let quoteId: string;
let partIds: string[];
beforeEach(async () => {
  const lists = new MemoryListClient();
  const lib = new MemoryLibrary();
  const files = new LibraryFiles(lib, "https://x.invalid/sites/PARTS", { waits: [] });
  ds = createSharePointDataService(lists, { now: () => now, user: () => "k@x.invalid" }, files);
  const seed = sampleSeed();
  for (const e of ["sapProfiles", "charMap", "classes", "suppliers", "materialGroups", "toolLines"] as const)
    await ds.repo(e).bulkCreate(seed.entities[e] as never);
  await startLibrary(ds, now);
  const q = await ds.repo("quotes").create({ file_name: "a.pdf", kind: "pdf", content: "AQID" });
  quoteId = q.id;
  partIds = [];
  const ready = (seed.entities.parts as { status: string }[]).find((p) => p.status === "ready_for_sap")!;
  for (let i = 0; i < N; i++) {
    const p = await ds.repo("parts").create({
      ...ready,
      sap_system: "C48",
      quote_id: q.id,
      desc_en: `Sensor ${i}`,
      mfr_part_no: `S-${i}`,
    } as never);
    partIds.push(p.id);
    await ds
      .repo("quoteLines")
      .create({ quote_id: q.id, pos: String(i), check: "OK", part_id: p.id } as never);
  }
  ds.refresh();
  count(lists as never, lib as never);
});

describe(`a quote with ${N} lines and parts`, () => {
  it("text file for SAP", async () => {
    const r = await requestFilesFor(ds, partIds, input);
    // it was 111 in a row before 2026-12-23
    expect(calls.inARow).toBeLessThan(45);
    expect(r.failed).toEqual([]);
    expect(r.files[0]!.parts.map((p) => p.id)).toEqual(partIds);
  });
  it("delete it", async () => {
    await deleteQuote(ds, (await ds.repo("quotes").all())[0]!, input);
    // it was 124 in a row before 2026-12-23; more than a few at once and SharePoint slows the app down
    expect(calls.inARow).toBeLessThan(32);
    expect(calls.atOnce).toBeLessThanOrEqual(6);
    expect(await ds.repo("parts").count()).toBe(0);
    expect(await ds.repo("quoteLines").count()).toBe(0);
    expect(await ds.repo("quotes").get(quoteId)).toBeNull();
  });
});
