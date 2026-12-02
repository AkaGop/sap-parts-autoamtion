/**
 * Normalise stage (M4.2): the read document as clean values - ISO dates, ISO 4217 currency, validity as a date -
 * plus fields the Python tool did not read (payment terms, Incoterms, minimum order amount, VAT, inquiry).
 */
import type { QuoteDoc } from "./model";
import { dmyToIso, num, numAuto } from "./normalise";

/** ISO 4217 codes the app knows (exchange rates exist or are likely). */
export const CURRENCIES = new Set([
  "EUR",
  "USD",
  "JPY",
  "CHF",
  "GBP",
  "CNY",
  "TWD",
  "KRW",
  "SEK",
  "DKK",
  "NOK",
  "PLN",
  "CZK",
  "HUF",
  "SGD",
  "HKD",
  "INR",
  "CAD",
  "AUD",
  "MYR",
  "THB",
]);
export const INCOTERMS = [
  "EXW",
  "FCA",
  "FAS",
  "FOB",
  "CFR",
  "CIF",
  "CPT",
  "CIP",
  "DAP",
  "DPU",
  "DDP",
] as const;

export interface QuoteHeader {
  /** YYYY-MM-DD or "" */
  quote_date: string;
  valid_until: string;
  /** as printed, e.g. "30 Days" */
  validity_text: string;
  currency: string;
  currency_known: boolean;
  payment_terms: string;
  incoterms: string;
  min_order_amount: number | null;
  vat_rate: number | null;
  vat_amount: number | null;
  inquiry_ref: string;
}

export function readHeader(doc: QuoteDoc, text: string): QuoteHeader {
  const validity = /\(([^)]*)\)\s*$/.exec(doc.valid_until)?.[1] ?? "";
  const pay =
    /(?:payment terms|zahlungsbedingungen|terms of payment)\s*:\s*([^\n]{2,60})/i.exec(text)?.[1] ?? "";
  const inc = new RegExp(`\\b(${INCOTERMS.join("|")})\\b`).exec(text)?.[1] ?? "";
  const min =
    /(?:minimum order (?:amount|value)|mindestbestellwert|mindermengenzuschlag ab)[^\d\n]{0,25}([\d.,']+)/i.exec(
      text,
    )?.[1];
  const vat = /\+?\s*(\d{1,2}(?:[.,]\d)?)\s*%\s*(?:VAT|MwSt\.?|USt\.?)\s+([\d.,']+)/i.exec(text);
  const inquiry = /(?:your inquiry|ihre anfrage)\s*:\s*([^\n]{2,60})/i.exec(text)?.[1] ?? "";
  const cur = doc.currency.toUpperCase();
  return {
    quote_date: dmyToIso(doc.doc_date),
    valid_until: dmyToIso(doc.valid_until),
    validity_text: validity,
    currency: cur,
    currency_known: CURRENCIES.has(cur),
    payment_terms: pay.trim(),
    incoterms: inc,
    min_order_amount: min ? numAuto(min) : null,
    vat_rate: vat ? num(vat[1]) : null,
    vat_amount: vat ? numAuto(vat[2]) : null,
    inquiry_ref: inquiry.trim(),
  };
}
