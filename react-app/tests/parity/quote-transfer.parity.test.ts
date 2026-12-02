/** M4.5: quote lines -> prefilled parts = Python quote_transfer.export_to_fill on the same sample quotes. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { QuoteDoc } from "../../src/domain/quotes/model";
import { dmyToIso } from "../../src/domain/quotes/normalise";
import { ClassHints, transferLines, type TransferResult } from "../../src/domain/quotes/transfer";
import { SupplierIndex } from "../../src/domain/supplier-match";
import { Translator, type GlossaryRow } from "../../src/domain/translator";
import type { SeedFile } from "../../src/seed/seed-format";
import docs from "../fixtures/python/quote_extract.json";
import fx from "../fixtures/python/quote_transfer.json";

const seed = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "../../public/seed/seed.json"), "utf8"),
) as SeedFile;
const e = seed.entities as unknown as Record<string, Record<string, unknown>[]>;
const refs = {
  rates: new Map(e.exchangeRates!.map((r) => [String(r.currency), Number(r.rate_to_eur)])),
  aliases: e.supplierAliases as never,
  suppliers: new SupplierIndex(e.suppliers as never),
  translator: new Translator(e.glossary as unknown as GlossaryRow[]),
  classes: new ClassHints(e.classes as never),
  knownParts: new Map<string, string>(),
};

// every quote of the samples, in the order Python wrote them to the Lines sheet
const all: QuoteDoc[] = [];
for (const name of ["stepan-pdf"]) all.push(docs.cases.find((c) => c.name === name)!.result as QuoteDoc);
for (const c of docs.cases.filter((c) => c.kind === "pdf" && c.name !== "stepan-pdf"))
  all.push(c.result as QuoteDoc);
for (const c of docs.cases.filter((c) => c.kind === "spl")) all.push(...(c.result as QuoteDoc[]));

const results: { file: string; r: TransferResult }[] = [];
all.forEach((doc, qi) => {
  const quote = {
    id: `Q${qi}`,
    file_name: doc.file,
    supplier_name: doc.supplier,
    quote_no: doc.doc_no,
    quote_date: dmyToIso(doc.doc_date),
    currency: doc.currency,
  };
  const lines = doc.lines.map((ln, i) => ({
    id: `L${qi}-${i}`,
    pos: ln.item,
    supplier_part_no: ln.supplier_part_no,
    mfr_part_no: ln.manufacturer_part_no,
    description: ln.description,
    qty: ln.qty,
    unit: ln.unit,
    unit_price: ln.unit_price,
    price_per: ln.price_per,
    discount_pct: ln.discount_pct ?? (doc.discount_pct || null),
    moq: ln.moq,
    lead_time_days: ln.delivery_days ?? doc.delivery_days,
    ats_matnr: ln.customer_material_no,
    notes: ln.notes,
    country: ln.country,
    hs_code: ln.hs_code,
    part_id: null,
  }));
  for (const r of transferLines(quote, lines, refs)) results.push({ file: doc.file, r });
});

const APP_NOTE = /^(English|German) description shortened|^unit ".*" has more than 3 letters/;
const blank = (v: unknown) => (v === null || v === undefined ? "" : v);
/** decision 46: equal supplier scores are listed by name (Python: file order) - compare the candidates as a set */
const sortCands = (t: unknown) =>
  String(t).replace(
    /choose the supplier no\.: ([^;]*)/,
    (_m, c: string) => `choose the supplier no.: ${c.split(" / ").sort().join(" / ")}`,
  );

describe("quote lines -> parts = Python export_to_fill", () => {
  it("covers the same lines", () => {
    expect(results.length).toBe(fx.lines.length);
  });
  it.each(fx.lines.map((l, i) => [`${l.file} pos. ${l.item}`, i] as const))("%s", (_n, i) => {
    const py = fx.lines[i]!;
    const { r } = results[i]!;
    expect([results[i]!.file, r.pos]).toEqual([py.file, py.item]);
    if (py.transferred !== "To fill") {
      expect(r.skip).toBe(py.transferred);
      return;
    }
    expect(r.skip).toBe("");
    const row = fx.rows.find((x) => x.quote_row === py.row)!;
    const p = r.part!;
    const german = p.desc_en_suggested || String(row.remarks ?? "").includes("description is German");
    expect({
      item: r.pos,
      mfr_part_no: p.mfr_part_no,
      ...(german ? {} : { desc_en: p.desc_en }),
      ...(p.desc_de === blank(row.desc_de) ||
      r.notes.some((n) => n.startsWith("German description shortened"))
        ? {}
        : { desc_de: p.desc_de }),
      base_uom: p.base_uom,
      price: p.price,
      class_hint: r.class_hint,
      class_other: r.class_other,
      moq: p.moq,
      manufacturer_no: p.manufacturer_no,
      planned_deliv_time: p.planned_deliv_time,
      country_origin: p.country_origin,
      remarks: sortCands(r.notes.filter((n) => !APP_NOTE.test(n)).join("; ")),
      manufacturer_name: p.manufacturer_name,
      src_desc: p.src_desc,
      src_mfr_part: p.src_mfr_part,
      src_qty: p.src_qty,
      comm_code: p.comm_code,
    }).toEqual({
      item: row.item,
      mfr_part_no: row.mfr_part_no,
      ...(german ? {} : { desc_en: blank(row.desc_en) }),
      ...(p.desc_de === blank(row.desc_de) ||
      r.notes.some((n) => n.startsWith("German description shortened"))
        ? {}
        : { desc_de: blank(row.desc_de) }),
      base_uom: row.base_uom,
      price: row.price,
      class_hint: blank(row.class_hint),
      class_other: blank(row.class_other),
      moq: row.moq,
      manufacturer_no: blank(row.manufacturer_no),
      planned_deliv_time: row.planned_deliv_time,
      country_origin: blank(row.country_origin),
      remarks: sortCands(blank(row.remarks)),
      manufacturer_name: blank(row.manufacturer_name),
      src_desc: blank(row.src_desc),
      src_mfr_part: blank(row.src_mfr_part),
      src_qty: row.src_qty,
      comm_code: blank(row.comm_code),
    });
    expect(p.src_ref).toContain(String(row.quote));
  });
});
