/** M4.4: quote validation rules (decision 61). */
import { describe, expect, it } from "vitest";
import type { QuoteHeader } from "../../src/domain/quotes/header";
import { newDoc, newLine, type QuoteDoc } from "../../src/domain/quotes/model";
import { netPriceEur, rateFor, validateQuote, worstLevel } from "../../src/domain/quotes/validate";

const today = new Date("2026-12-02T00:00:00Z");
const head = (p: Partial<QuoteHeader> = {}): QuoteHeader => ({
  quote_date: "2026-11-20",
  valid_until: "2026-12-31",
  validity_text: "",
  currency: "EUR",
  currency_known: true,
  payment_terms: "",
  incoterms: "",
  min_order_amount: null,
  vat_rate: null,
  vat_amount: null,
  inquiry_ref: "",
  ...p,
});
const good = () =>
  newLine({
    item: "1",
    supplier_part_no: "A-1",
    manufacturer_part_no: "KQG2L12-02S",
    description: "Push-in elbow fitting 12 mm",
    qty: 10,
    unit: "PCS",
    unit_price: 9.5,
    line_value: 95,
  });
const doc = (p: Partial<QuoteDoc> = {}) =>
  newDoc("q.pdf", {
    supplier: "Stepan GmbH",
    layout: "Stepan offer",
    doc_no: "1",
    currency: "EUR",
    items_total: 95,
    lines: [good()],
    ...p,
  });
const ctx = {
  today,
  rates: new Map([
    ["USD", 0.92],
    ["JPY", 0.0061],
  ]),
  quotes: [],
};
const codes = (v: { code: string }[]) => v.map((i) => i.code);

describe("validateQuote", () => {
  it("passes a clean quote", () => {
    const v = validateQuote(doc(), head(), ctx);
    expect(v.issues).toEqual([]);
    expect(v.lines[0]).toEqual({ check: "OK", issues: [], net_price_eur: 9.5 });
  });

  it("checks the document totals, VAT, validity, age, currency and duplicates", () => {
    const d = doc({ items_total: 100, final_amount: 130, currency: "CHF" });
    const v = validateQuote(
      d,
      head({
        valid_until: "2026-11-01",
        quote_date: "2025-06-01",
        vat_amount: 19,
        vat_rate: 17,
        min_order_amount: 50,
      }),
      { ...ctx, quotes: [{ id: "Q-00001", supplier_name: "stepan gmbh ", quote_no: "1" }] },
    );
    expect(codes(v.issues)).toEqual([
      "sum",
      "vat_sum",
      "vat_rate",
      "expired",
      "old",
      "no_rate",
      "min_order",
      "duplicate_quote",
    ]);
    expect(v.issues.find((i) => i.code === "sum")!.message).toContain("95.00");
    expect(worstLevel(v.issues)).toBe("check");
    expect(v.lines[0]!.net_price_eur).toBeNull();
  });

  it("flags an empty or unreadable document and a new layout", () => {
    const v = validateQuote(doc({ lines: [], items_total: null, layout: "UNKNOWN layout" }), head(), ctx);
    expect(codes(v.issues)).toEqual(["no_lines", "new_layout"]);
    expect(worstLevel(v.issues)).toBe("error");
    expect(codes(validateQuote(doc({ items_total: null }), head(), ctx).issues)).toEqual(["no_total"]);
    expect(codes(validateQuote(doc({ currency: "" }), head(), ctx).issues)).toEqual(["no_currency"]);
  });

  it("checks each line and takes the worst level", () => {
    const lines = [
      newLine({ ...good(), description: "", unit_price: null }),
      newLine({
        ...good(),
        description: "Edelstahl-Einschraubwinkel 360° schwenkbar",
        notes: ["description is German"],
      }),
      newLine({ ...good(), unit: "XYZ", manufacturer_part_no: "", supplier_part_no: "" }),
      newLine({ ...good(), line_value: 120 }),
      newLine({
        ...good(),
        price_per: 100,
        unit_price: 950,
        notes: ["quoted more than once - quantities added"],
      }),
      newLine({ ...good(), customer_material_no: "40012345" }),
      newLine({ ...good(), unit_price: 0 }),
    ];
    const v = validateQuote(doc({ lines, items_total: null }), head(), {
      ...ctx,
      duplicate: (l) => (l.unit === "XYZ" ? "known" : ""),
    });
    expect(v.lines.map((l) => l.check)).toEqual([
      "ERROR",
      "CHECK",
      "CHECK",
      "CHECK",
      "NOTE",
      "IN_SAP",
      "ERROR",
    ]);
    expect(codes(v.lines[0]!.issues)).toEqual(["no_desc", "no_price"]);
    expect(codes(v.lines[1]!.issues)).toEqual(["desc_long", "german"]);
    expect(v.lines[1]!.issues[0]!.message).toContain("42 characters");
    expect(codes(v.lines[2]!.issues)).toEqual(["no_part_no", "no_mfr_part", "unit", "duplicate"]);
    expect(codes(v.lines[3]!.issues)).toEqual(["qty_price"]);
    expect(codes(v.lines[4]!.issues)).toEqual(["price_per", "merged"]);
    expect(v.lines[4]!.net_price_eur).toBe(9.5);
    expect(codes(v.lines[6]!.issues)).toEqual(["price_zero"]);
  });
});

describe("prices in EUR", () => {
  it("applies price unit, discount and exchange rate", () => {
    const rates = new Map([["JPY", 0.0061]]);
    expect(rateFor("EUR", rates)).toBe(1);
    expect(rateFor("", rates)).toBe(1);
    expect(rateFor("jpy", rates)).toBe(0.0061);
    expect(rateFor("CHF", rates)).toBeNull();
    const d = newDoc("x", { currency: "JPY", discount_pct: 10 });
    expect(netPriceEur(newLine({ unit_price: 10000, price_per: 1 }), d, 0.0061)).toBe(54.9);
    expect(netPriceEur(newLine({ unit_price: 10000, price_per: 10, discount_pct: 0 }), d, 0.0061)).toBe(6.1);
    expect(netPriceEur(newLine({ unit_price: null }), d, 1)).toBeNull();
  });
});
