/** M4.4: read, validate and keep quotes (decision 61). */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { beforeEach, describe, expect, it } from "vitest";
import { MemoryDriver } from "../../src/repositories/local/driver";
import type { DataService } from "../../src/services/data-service";
import type { PdfJsLike } from "../../src/services/pdf-reader";
import {
  deleteQuote,
  issuesOf,
  listQuotes,
  fileOf,
  quoteLines,
  readQuoteFile,
  saveQuotes,
  supplierNoFor,
  partsToDelete,
} from "../../src/services/quote-service";
import { addAttachment } from "../../src/services/attachment-service";
import { newPart } from "../sample/new-part";
import { createLocalDataService } from "../../src/services/service-factory";

const today = new Date("2026-12-02T00:00:00Z");
const SAMPLES = resolve(import.meta.dirname, "../../../samples/quotes");
const file = (name: string) => ({ name, bytes: new Uint8Array(readFileSync(resolve(SAMPLES, name))) });
const deps = { pdfjs: pdfjs as unknown as PdfJsLike, today };
const all = () => true;

let ds: DataService;
beforeEach(async () => {
  ds = createLocalDataService(new MemoryDriver(), { now: () => today, user: () => "kelly@x.invalid" });
  await ds.repo("exchangeRates").create({ currency: "JPY", rate_to_eur: 0.0061 } as never);
  await ds.repo("supplierAliases").create({ quote_name: "Hirata", supplier_no: "467470" } as never);
});

describe("quote service", () => {
  it("reads the Stepan offer: one line, its checks and where it is in the PDF", async () => {
    const read = await readQuoteFile(file("Stepan offer 16621-1.pdf"), deps);
    expect(read.kind).toBe("pdf");
    expect(read.quotes).toHaveLength(1);
    const [q] = await saveQuotes(ds, read, all, today);
    expect(q).toMatchObject({
      supplier_name: "Stepan GmbH",
      quote_no: "16621-1",
      quote_date: "2026-09-30",
      valid_until: "2026-10-30",
      currency: "EUR",
      net_total: 962.9,
      line_count: 1,
      check_count: 1,
      mime: "application/pdf",
    });
    expect(issuesOf(q!.issues).map((i) => i.code)).toEqual(["expired", "min_order"]);
    const lines = await quoteLines(ds, q!.id);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      pos: "1",
      mfr_part_no: "KQG2L12-02S",
      check: "CHECK",
      net_price_eur: 96.29,
    });
    expect(issuesOf(lines[0]!.issues).map((i) => i.code)).toEqual(["desc_long", "german"]);
    const area = lines[0]!.source_area as { page: number; top: number; bottom: number; page_height: number };
    expect(area.page).toBe(1);
    expect(area.bottom).toBeGreaterThan(area.top);
    expect(area.bottom).toBeLessThan(area.page_height);
    // the file is kept, the list leaves it out, the audit log only has its size
    expect(fileOf(await ds.repo("quotes").get(q!.id)).bytes.length).toBe(read.bytes.length);
    expect((await listQuotes(ds))[0]!.content).toBeNull();
    // the same quote again is flagged
    const [again] = await saveQuotes(
      ds,
      await readQuoteFile(file("Stepan offer 16621-1.pdf"), deps),
      all,
      today,
    );
    expect(issuesOf(again!.issues).map((i) => i.code)).toContain("duplicate_quote");
  });

  it("finds the supplier number through the aliases and reads a JPY quote", async () => {
    const read = await readQuoteFile(file("synthetic/Hirata Quote for Magazine Parts List.pdf"), deps);
    const [q] = await saveQuotes(ds, read, all, today);
    expect(q!.supplier_no).toBe("467470");
    const lines = await quoteLines(ds, q!.id);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.every((l) => l.source_area !== null)).toBe(true);
    expect(lines[0]!.net_price_eur).not.toBeNull();
  });

  it("reads a spare part list into one quote per supplier", async () => {
    const read = await readQuoteFile(file("synthetic/AT&S spare part list F.HTB_ICS.MT-05E-0815.xlsx"), deps);
    expect(read.kind).toBe("spare_part_list");
    const saved = await saveQuotes(ds, read, all, today);
    expect(saved.length).toBe(read.quotes.length);
    expect(saved.every((q) => q.kind === "spare_part_list")).toBe(true);
  });

  it("keeps a scanned PDF with an error and refuses other files", async () => {
    const [q] = await saveQuotes(
      ds,
      await readQuoteFile(file("synthetic/Scanned page.pdf"), deps),
      all,
      today,
    );
    expect(issuesOf(q!.issues)[0]!.code).toBe("no_lines");
    await expect(readQuoteFile({ name: "a.docx", bytes: new Uint8Array([1]) }, deps)).rejects.toThrow(
      /Only PDF/,
    );
    await expect(readQuoteFile({ name: "a.pdf", bytes: new Uint8Array() }, deps)).rejects.toThrow(/empty/);
    await expect(readQuoteFile({ name: "a.pdf", bytes: new Uint8Array([1, 2, 3]) }, deps)).rejects.toThrow(
      /cannot be opened/,
    );
  });

  it("needs the right quotes.upload and deletes quote and lines", async () => {
    const read = await readQuoteFile(file("Stepan offer 16621-1.pdf"), deps);
    await expect(saveQuotes(ds, read, () => false, today)).rejects.toThrow(/quotes.upload/);
    const [q] = await saveQuotes(ds, read, all, today);
    await deleteQuote(ds, q!, { can: all, user: "kelly@x.invalid" });
    expect(await listQuotes(ds)).toEqual([]);
    expect(await ds.repo("quoteLines").count()).toBe(0);
  });

  it("deletes every part of the quote that is not created in SAP; created parts stay", async () => {
    const [q] = await saveQuotes(ds, await readQuoteFile(file("Stepan offer 16621-1.pdf"), deps), all, today);
    const part = async (status: string, more: Record<string, unknown> = {}) => {
      const p = await newPart(ds, { desc_en: status, sap_system: "C48" });
      return ds.repo("parts").update(p.id, { quote_id: q!.id, status, ...more } as never, p.version);
    };
    const toFill = await part("to_fill");
    await part("ready_for_sap");
    await part("cancelled");
    const waiting = await part("in_handover");
    const created = await part("created", { sap_matnr: "6025001" });
    const other = await newPart(ds, { desc_en: "other quote", sap_system: "C48" });
    const run = (ids: string[]) =>
      ds.repo("handovers").create({
        sap_system: "C48",
        part_ids: ids,
        file_name: "SAP_request.txt",
        exported_by: "kelly@x.invalid",
        exported_at: today.toISOString(),
        result_rows: ids.map((part_id) => ({ part_id })),
      } as never);
    const onlyThis = await run([waiting.id]);
    const mixed = await run([waiting.id, created.id, other.id]);
    await addAttachment(
      ds,
      toFill,
      { name: "sheet.pdf", bytes: new Uint8Array([37, 80, 68, 70]) },
      "datasheet",
      all,
    );
    expect((await partsToDelete(ds, q!.id)).map((p) => p.status).sort()).toEqual([
      "cancelled",
      "in_handover",
      "ready_for_sap",
      "to_fill",
    ]);

    const noCancel = (r: string) => r !== "parts.cancel";
    await expect(deleteQuote(ds, q!, { can: noCancel, user: "kelly@x.invalid" })).rejects.toThrow(
      /parts.cancel/,
    );
    expect(await ds.repo("parts").count()).toBe(6);

    expect(await deleteQuote(ds, q!, { can: all, user: "kelly@x.invalid" })).toEqual({ parts: 4, kept: 1 });
    // a part is created in SAP: the quote and its lines stay, archived, so the part keeps its PDF
    const [still] = await listQuotes(ds);
    expect(still!.id).toBe(q!.id);
    expect(still!.archived_at).toBeTruthy();
    expect(await ds.repo("quoteLines").count()).toBe(still!.line_count);
    expect(await ds.repo("attachments").count()).toBe(0);
    expect((await ds.repo("parts").all()).map((p) => p.id).sort()).toEqual([created.id, other.id].sort());
    expect(await ds.repo("handovers").get(onlyThis.id)).toBeNull();
    const left = (await ds.repo("handovers").get(mixed.id))!;
    expect(left.part_ids).toEqual([created.id, other.id]);
    expect(left.result_rows).toEqual([{ part_id: created.id }, { part_id: other.id }]);
  });

  it("lines of deleted parts are free again when the quote stays", async () => {
    const [q] = await saveQuotes(ds, await readQuoteFile(file("Stepan offer 16621-1.pdf"), deps), all, today);
    const [line] = await ds.repo("quoteLines").all({ quote_id: q!.id });
    const p = await newPart(ds, { desc_en: "to fill", sap_system: "C48" });
    await ds.repo("parts").update(p.id, { quote_id: q!.id } as never, p.version);
    await ds.repo("quoteLines").update(line!.id, { part_id: p.id }, line!.version);
    const c = await newPart(ds, { desc_en: "created", sap_system: "C48" });
    await ds
      .repo("parts")
      .update(c.id, { quote_id: q!.id, status: "created", sap_matnr: "6025002" } as never, c.version);
    expect(await deleteQuote(ds, q!, { can: all, user: "kelly@x.invalid" })).toEqual({ parts: 1, kept: 1 });
    expect((await ds.repo("quoteLines").get(line!.id))!.part_id).toBeNull();
  });

  it("a quote without parts to delete needs only quotes.upload", async () => {
    const [q] = await saveQuotes(ds, await readQuoteFile(file("Stepan offer 16621-1.pdf"), deps), all, today);
    expect(await deleteQuote(ds, q!, { can: (r) => r === "quotes.upload", user: "kelly@x.invalid" })).toEqual(
      { parts: 0, kept: 0 },
    );
  });

  it("matches supplier names", () => {
    const aliases = [{ quote_name: "SAT Electronic", supplier_no: "462777" }] as never;
    expect(supplierNoFor("SAT Electronic GmbH", { aliases, suppliers: null })).toBe("462777");
    expect(supplierNoFor("SAT", { aliases, suppliers: null })).toBe("");
    expect(supplierNoFor("", { aliases, suppliers: null })).toBe("");
  });
});
