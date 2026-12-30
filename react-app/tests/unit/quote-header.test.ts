import { describe, expect, it } from "vitest";
import { readHeader } from "../../src/domain/quotes/header";
import { newDoc } from "../../src/domain/quotes/model";
import plumber from "../fixtures/python/stepan_pdfplumber.json";
import fixture from "../fixtures/python/quote_extract.json";
import type { QuoteDoc } from "../../src/domain/quotes/model";

const text = plumber.pages[0]!.lines.join("\n");
const stepan = fixture.cases[0]!.result as unknown as QuoteDoc;

describe("quote header (normalise stage)", () => {
  it("Stepan: ISO dates, validity, currency, payment, Incoterm, minimum order, VAT, inquiry", () => {
    expect(readHeader(stepan, text)).toEqual({
      quote_date: "2026-09-30",
      valid_until: "2026-10-30",
      validity_text: "30 Days",
      currency: "EUR",
      currency_known: true,
      payment_terms: "60 days net",
      incoterms: "DDP",
      min_order_amount: 150,
      vat_rate: 20,
      vat_amount: 192.58,
      inquiry_ref: "Service // 23.09.2026",
    });
  });
  it("German texts, unknown currency, nothing found", () => {
    const doc = newDoc("x.pdf", { doc_date: "1.2.2026", currency: "xyz", valid_until: "31.03.2026" });
    const h = readHeader(
      doc,
      "Zahlungsbedingungen: 30 Tage netto\nLieferung FCA Leoben\nMindestbestellwert EUR 1.000,00\nzzgl. 19 % MwSt 190,00",
    );
    expect(h).toMatchObject({
      quote_date: "",
      valid_until: "2026-03-31",
      validity_text: "",
      currency: "XYZ",
      currency_known: false,
      payment_terms: "30 Tage netto",
      incoterms: "FCA",
      min_order_amount: 1000,
      vat_rate: 19,
      vat_amount: 190,
    });
    expect(readHeader(newDoc("y.pdf"), "nothing")).toMatchObject({
      payment_terms: "",
      incoterms: "",
      min_order_amount: null,
      vat_rate: null,
      inquiry_ref: "",
    });
  });
});
