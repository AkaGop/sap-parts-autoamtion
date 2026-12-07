/** M5.1: MM01 values of a part = Python SparePartCreator (main_values, valuation, PO texts, characteristics). */
import { describe, expect, it } from "vitest";
import {
  charValues,
  mainValues,
  partToRow,
  poTextDe,
  poTextEn,
  valuationValues,
  type Defaults,
} from "../../src/domain/sap-values";
import fx from "../fixtures/python/sap_values.json";

const today = new Date(2026, 11, 2, 12);
const charmap = fx.charmap as [string, string][];
const variants = fx.variants as Record<string, Defaults>;

describe("MM01 values = Python", () => {
  it.each(fx.cases.map((c) => [`${c.variant} / part ${c.part}`, c] as const))("%s", (_n, c) => {
    const d = { ...(fx.defaults as Defaults), ...variants[c.variant] };
    const r = partToRow(fx.parts[c.part] as Record<string, unknown>);
    expect(mainValues(r, d, today)).toEqual(c.main);
    expect(valuationValues(r, d, "NEW")).toEqual(c.new);
    // Decision 82: UNV puts the price into the moving price (V), Python used the standard price.
    const { standard_price, ...unv } = c.unv as Record<string, string>;
    expect(valuationValues(r, d, "UNV")).toEqual({ ...unv, moving_price: standard_price });
    expect(poTextEn(r, d)).toBe(c.po_en);
    expect(poTextDe(r, d)).toBe(c.po_de);
    expect(charValues(r, d, charmap)).toEqual({ values: c.chars, extra: c.extra, warnings: c.warnings });
  });
});
