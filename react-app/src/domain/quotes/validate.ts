/**
 * Validate stage (M4.4, ARCHITECTURE section 10): business rules on the read quote, each with a severity -
 * ERROR (cannot become a part as it is), CHECK (look at it), NOTE (good to know). The line result is the worst
 * level; a line the supplier already quotes with an AT&S number is IN_SAP. Decision 61.
 */
import { UNITS } from "../part-form";
import type { QuoteHeader } from "./header";
import type { QuoteDoc, QuoteLine } from "./model";
import { f2 } from "./model";
import { pyRound } from "./normalise";

export type Level = "error" | "check" | "note";
export interface QuoteIssue {
  level: Level;
  code: string;
  message: string;
}
export type LineCheck = "OK" | "NOTE" | "CHECK" | "ERROR" | "IN_SAP";

export interface ValidateContext {
  today: Date;
  /** currency -> 1 unit = x EUR (EUR itself need not be listed) */
  rates: ReadonlyMap<string, number>;
  /** other quotes already uploaded */
  quotes: readonly { id: string; supplier_name: string | null; quote_no: string | null }[];
  /** line -> why it may be a duplicate ("" = none): master list / parts with the same part number */
  duplicate?: (ln: QuoteLine) => string;
}
export interface ValidatedLine {
  check: LineCheck;
  issues: QuoteIssue[];
  /** net price per unit in EUR (discount and price unit applied), null when it cannot be computed */
  net_price_eur: number | null;
}
export interface Validated {
  issues: QuoteIssue[];
  lines: ValidatedLine[];
}

export const VAT_RATES = [0, 5, 7, 8, 10, 12, 13, 19, 20, 21, 22, 23, 24, 25, 27];
const SAP_UNITS = new Set(UNITS);
const GERMAN_NOTE = "description is German";
const issue = (level: Level, code: string, message: string): QuoteIssue => ({ level, code, message });
const DAY = 86_400_000;

export function rateFor(currency: string, rates: ReadonlyMap<string, number>): number | null {
  if (!currency || currency === "EUR") return 1;
  return rates.get(currency.toUpperCase()) ?? null;
}

export function netPriceEur(ln: QuoteLine, doc: QuoteDoc, rate: number | null): number | null {
  if (ln.unit_price === null || rate === null) return null;
  const disc = ln.discount_pct ?? doc.discount_pct ?? 0;
  return pyRound((ln.unit_price / (ln.price_per || 1)) * (1 - disc / 100) * rate, 4);
}

const sameSupplier = (a: string | null, b: string) =>
  (a ?? "").trim().toLowerCase() === b.trim().toLowerCase();

export function validateQuote(doc: QuoteDoc, head: QuoteHeader, ctx: ValidateContext): Validated {
  const issues: QuoteIssue[] = [];
  const rate = rateFor(doc.currency, ctx.rates);
  const t0 = Date.UTC(ctx.today.getUTCFullYear(), ctx.today.getUTCMonth(), ctx.today.getUTCDate());

  // ---- document
  if (!doc.lines.length) issues.push(issue("error", "no_lines", "No lines could be read from this file."));
  if (doc.layout.startsWith("new layout") || doc.layout === "UNKNOWN layout")
    issues.push(
      issue(
        "note",
        "new_layout",
        "New supplier layout, read by the general reader - compare every line with the file.",
      ),
    );
  const values = doc.lines.map((l) => l.line_value).filter((v): v is number => v !== null);
  if (doc.items_total !== null && values.length) {
    const s = pyRound(
      values.reduce((a, b) => a + b, 0),
      2,
    );
    if (Math.abs(s - doc.items_total) > 0.05)
      issues.push(
        issue(
          "check",
          "sum",
          `Sum of the lines ${f2(s)} is not the net total ${f2(doc.items_total)} - a line may be missing.`,
        ),
      );
  } else if (
    doc.lines.length &&
    doc.items_total === null &&
    doc.layout !== "Hirata parts price list" &&
    !doc.layout.startsWith("AT&S")
  )
    issues.push(issue("note", "no_total", "No net total found - the sum of the lines cannot be checked."));
  if (doc.items_total !== null && head.vat_amount !== null && doc.final_amount !== null) {
    const gross = pyRound(doc.items_total + head.vat_amount, 2);
    if (Math.abs(gross - doc.final_amount) > 0.05)
      issues.push(
        issue(
          "check",
          "vat_sum",
          `Net ${f2(doc.items_total)} + VAT ${f2(head.vat_amount)} = ${f2(gross)}, but the offer amount is ${f2(doc.final_amount)}.`,
        ),
      );
  }
  if (head.vat_rate !== null && !VAT_RATES.includes(head.vat_rate))
    issues.push(issue("check", "vat_rate", `VAT rate ${head.vat_rate} % is unusual.`));
  if (head.valid_until && Date.parse(head.valid_until) < t0)
    issues.push(
      issue(
        "check",
        "expired",
        `The quote was valid until ${doc.valid_until.slice(0, 10)} - ask the supplier to confirm the prices.`,
      ),
    );
  if (head.quote_date) {
    const age = Math.round((t0 - Date.parse(head.quote_date)) / DAY);
    if (age > 365)
      issues.push(
        issue("check", "old", `The quote is ${Math.floor(age / 30)} months old - prices may be outdated.`),
      );
  }
  if (!doc.currency)
    issues.push(issue("check", "no_currency", "No currency found - set it before creating parts."));
  else if (rate === null)
    issues.push(
      issue(
        "check",
        "no_rate",
        `No exchange rate for ${doc.currency} - add it under Reference data > Exchange rates, prices in EUR are missing.`,
      ),
    );
  if (head.min_order_amount !== null)
    issues.push(
      issue("note", "min_order", `Minimum order amount ${f2(head.min_order_amount)} ${doc.currency}.`),
    );
  const dup = ctx.quotes.find(
    (q) => doc.doc_no && q.quote_no === doc.doc_no && sameSupplier(q.supplier_name, doc.supplier),
  );
  if (dup)
    issues.push(
      issue(
        "check",
        "duplicate_quote",
        `This quote (${doc.supplier} ${doc.doc_no}) was already uploaded as ${dup.id}.`,
      ),
    );

  // ---- lines
  const lines = doc.lines.map((ln): ValidatedLine => {
    const li: QuoteIssue[] = [];
    const n = [...ln.description].length;
    if (!ln.description.trim()) li.push(issue("error", "no_desc", "No description."));
    else if (n > 40)
      li.push(
        issue(
          "check",
          "desc_long",
          `Description has ${n} characters - SAP allows 40, shorten it in the part.`,
        ),
      );
    if (ln.notes.includes(GERMAN_NOTE))
      li.push(issue("check", "german", "Description is German - the part needs an English text."));
    if (!ln.supplier_part_no) li.push(issue("check", "no_part_no", "No supplier part number."));
    if (!ln.manufacturer_part_no)
      li.push(issue("check", "no_mfr_part", "No manufacturer part number - enter it in the part."));
    if (ln.unit && !SAP_UNITS.has(ln.unit))
      li.push(
        issue(
          "check",
          "unit",
          `Unit "${ln.unit}" is not an SAP unit (${[...SAP_UNITS].slice(0, 6).join(", ")}, ...).`,
        ),
      );
    if (ln.unit_price === null) li.push(issue("error", "no_price", "No price."));
    else if (ln.unit_price <= 0) li.push(issue("error", "price_zero", "Price is 0 or negative."));
    if (ln.qty !== null && ln.unit_price !== null && ln.unit_price > 0 && ln.line_value !== null) {
      const calc = pyRound(
        ((ln.qty * ln.unit_price) / (ln.price_per || 1)) * (1 - (ln.discount_pct ?? 0) / 100),
        2,
      );
      if (Math.abs(calc - ln.line_value) > Math.max(0.02, 0.005 * ln.line_value))
        li.push(
          issue(
            "check",
            "qty_price",
            `Quantity x price = ${f2(calc)}, but the line value is ${f2(ln.line_value)}.`,
          ),
        );
    }
    if (ln.price_per !== 1) li.push(issue("note", "price_per", `Price is per ${ln.price_per} units.`));
    if (ln.notes.some((x) => x.startsWith("CHECK: price and quantity")))
      li.push(issue("check", "price_guess", "Price and quantity do not add up - compare with the file."));
    if (ln.notes.some((x) => x.startsWith("quoted more than once")))
      li.push(
        issue("note", "merged", `Quoted more than once (pos. ${ln.item}) - one line, quantities added.`),
      );
    if (ln.notes.some((x) => x.startsWith("several part numbers")))
      li.push(issue("check", "kit", "Several part numbers in one cell (kit?) - check."));
    if (ln.notes.some((x) => x.startsWith("model number contains Japanese")))
      li.push(
        issue(
          "check",
          "japanese",
          "Model number has Japanese characters - ask the supplier for the Latin part number.",
        ),
      );
    if (ln.customer_material_no)
      li.push(
        issue(
          "note",
          "in_sap",
          `Already in SAP as ${ln.customer_material_no} (the supplier quotes the AT&S number).`,
        ),
      );
    const d = ctx.duplicate?.(ln) ?? "";
    if (d) li.push(issue("check", "duplicate", d));
    const worst = li.some((i) => i.level === "error")
      ? "ERROR"
      : li.some((i) => i.level === "check")
        ? "CHECK"
        : li.length
          ? "NOTE"
          : "OK";
    return {
      check: ln.customer_material_no && worst !== "ERROR" ? "IN_SAP" : worst,
      issues: li,
      net_price_eur: netPriceEur(ln, doc, rate),
    };
  });
  return { issues, lines };
}

/** Worst level of a list ("" = none). */
export const worstLevel = (issues: readonly QuoteIssue[]): Level | "" =>
  issues.some((i) => i.level === "error")
    ? "error"
    : issues.some((i) => i.level === "check")
      ? "check"
      : issues.length
        ? "note"
        : "";
