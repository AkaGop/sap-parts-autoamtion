/** M4.5: ticked quote lines -> prefilled parts in To fill (decision 62). */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { beforeAll, describe, expect, it } from "vitest";
import { MemoryDriver } from "../../src/repositories/local/driver";
import type { DataService } from "../../src/services/data-service";
import type { PdfJsLike } from "../../src/services/pdf-reader";
import {
  createPartsFromQuote,
  quoteLines,
  readQuoteFile,
  saveQuotes,
} from "../../src/services/quote-service";
import { createLocalDataService } from "../../src/services/service-factory";
import type { SeedFile } from "../../src/seed/seed-format";

const today = new Date("2026-12-02T00:00:00Z");
const SAMPLES = resolve(import.meta.dirname, "../../../samples/quotes");
const deps = { pdfjs: pdfjs as unknown as PdfJsLike, today };
const all = () => true;
const seed = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "../../public/seed/seed.json"), "utf8"),
) as SeedFile;

let ds: DataService;
beforeAll(async () => {
  ds = createLocalDataService(new MemoryDriver(), { now: () => today, user: () => "kelly@x.invalid" });
  const e = seed.entities as unknown as Record<string, unknown[]>;
  for (const k of [
    "classes",
    "suppliers",
    "supplierAliases",
    "glossary",
    "exchangeRates",
    "sapProfiles",
  ] as const)
    await ds.repo(k).bulkCreate(e[k] as never);
});
const upload = async (file: string) => {
  const [q] = await saveQuotes(
    ds,
    await readQuoteFile(
      { name: file.split("/").pop()!, bytes: new Uint8Array(readFileSync(resolve(SAMPLES, file))) },
      deps,
    ),
    all,
    today,
  );
  return { quote: q!, lines: await quoteLines(ds, q!.id) };
};
const input = { sapSystem: "P50", user: "kelly@x.invalid", can: all, now: today };

describe("lines -> parts", () => {
  it("creates a prefilled part from the Stepan line and links the line", async () => {
    const { quote, lines } = await upload("Stepan offer 16621-1.pdf");
    const res = await createPartsFromQuote(ds, quote.id, [lines[0]!.id], input);
    expect(res.skipped).toEqual([]);
    const p = res.created[0]!.part;
    expect(p).toMatchObject({
      status: "to_fill",
      sap_system: "P50",
      mfr_part_no: "10018994",
      src_mfr_part: "KQG2L12-02S",
      src_desc: "Edelstahl-Einschraubwinkel 360° schwenkbar",
      src_qty: 10,
      base_uom: "PCS",
      price: 96.29,
      manufacturer_no: "360264",
      manufacturer_name: "Stepan",
      de_state: "suggested",
      quote_id: quote.id,
      quote_line_id: lines[0]!.id,
    });
    expect([...p.desc_de!].length).toBeLessThanOrEqual(40);
    expect(p.desc_de).toBe("Edelstahl-Einschraubwinkel 360°");
    expect(p.remarks).toContain(
      `2026-12-02 kelly@x.invalid: From quote ${quote.id}, pos. 1, Stepan GmbH 16621-1`,
    );
    expect(p.remarks).toContain("German description shortened from 42 to 31 characters");
    expect(p.remarks).toContain("supplier no. from the master list: STEPAN GMBH (AT)");
    expect((await quoteLines(ds, quote.id))[0]!.part_id).toBe(p.id);
    // again: the line already has its part
    const again = await createPartsFromQuote(ds, quote.id, [lines[0]!.id], input);
    expect(again.created).toEqual([]);
    expect(again.skipped[0]!.reason).toBe("a part for it exists already");
  });

  it("takes all Hirata lines with JPY -> EUR prices, unit, supplier and class hint", async () => {
    const { quote, lines } = await upload("synthetic/Hirata Quote for Magazine Parts List.pdf");
    const res = await createPartsFromQuote(
      ds,
      quote.id,
      lines.map((l) => l.id),
      input,
    );
    expect(res.created).toHaveLength(9);
    const first = res.created.find((c) => c.pos === "01")!.part;
    expect(first).toMatchObject({
      desc_en: "Bottom Frame",
      desc_de: "Unterer Rahmen",
      price: 264.74,
      moq: 1,
      manufacturer_no: "467470",
      country_origin: "JP",
      base_uom: "PCS",
    });
    expect(first.remarks).toContain("Class hint: COVER FRAME  |  ECL_B_27144001");
  });

  it("skips lines already in SAP and part numbers already in parts", async () => {
    const { quote, lines } = await upload("synthetic/SCHMID quotation 20261234.pdf");
    const res = await createPartsFromQuote(
      ds,
      quote.id,
      lines.map((l) => l.id),
      input,
    );
    expect(res.skipped.map((s) => s.reason)).toEqual(["not taken - already in SAP as 40001234"]);
    expect(res.created.map((c) => c.part.price)).toEqual([11.69, 118.75]);
    const again = await upload("synthetic/SCHMID quotation 20261234.pdf");
    const r2 = await createPartsFromQuote(
      ds,
      again.quote.id,
      again.lines.map((l) => l.id),
      input,
    );
    expect(r2.created).toEqual([]);
    expect(r2.skipped.slice(1).map((s) => s.reason)).toEqual(
      res.created.map(() => "a part for it exists already"),
    );
  });

  it("needs the right parts.create, a SAP system and ticked lines", async () => {
    const { quote, lines } = await upload("Stepan offer 16621-1.pdf");
    await expect(
      createPartsFromQuote(ds, quote.id, [lines[0]!.id], { ...input, can: () => false }),
    ).rejects.toThrow(/parts.create/);
    await expect(
      createPartsFromQuote(ds, quote.id, [lines[0]!.id], { ...input, sapSystem: "X" }),
    ).rejects.toThrow(/SAP system/);
    await expect(createPartsFromQuote(ds, quote.id, [], input)).rejects.toThrow(/Tick the lines/);
  });
});
