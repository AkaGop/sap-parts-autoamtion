/**
 * Supplier templates (M4.2 / M4.3, decision 60). A template = fingerprint (texts that must all be on the
 * document) + document fields as a table of patterns + a line reader. Same rules and results as the Python
 * parsers `parse_stepan`, `parse_schmid`, `parse_hirata` (parity fixture quote_extract.json).
 */
import type { QuoteDoc } from "./model";
import { newLine, type QuoteLine } from "./model";
import { deliveryToDays, formatDmy, num, parseDmy } from "./normalise";
import type { Word } from "./pdf-words";

export interface ParseInput {
  text: string;
  /** words per page */
  words: Word[][];
}
export interface Template {
  id: "stepan" | "schmid" | "hirata";
  supplier: string;
  layout: string;
  /** all of these texts must be on the document */
  fingerprint: string[];
  /** document fields: first match group -> field (applied in this order) */
  fields: FieldRule[];
  lines: (doc: QuoteDoc, input: ParseInput) => void;
}
interface FieldRule {
  field:
    | "doc_no"
    | "doc_date"
    | "valid_until"
    | "delivery_text"
    | "currency"
    | "items_total"
    | "final_amount"
    | "discount_pct";
  re: RegExp;
  /** how the matched text is stored: as text (trimmed), German number, or a fixed fallback when missing */
  as?: "text" | "num";
  fallback?: string | number | null;
}

function applyFields(doc: QuoteDoc, text: string, rules: readonly FieldRule[]) {
  for (const r of rules) {
    const m = r.re.exec(text);
    const raw = m?.[1];
    if (raw === undefined) {
      if (r.fallback !== undefined) (doc as unknown as Record<string, unknown>)[r.field] = r.fallback;
      continue;
    }
    (doc as unknown as Record<string, unknown>)[r.field] =
      r.as === "num" ? (num(raw) ?? (r.field === "discount_pct" ? 0 : null)) : raw.trim();
  }
}

// ---------------------------------------------------------------- Stepan offer
const STEPAN_ITEM =
  /^(\d{1,3})\s+(\S+)\s+(.+?)\s+([\d.,]+)\s+(pcs\.?|pc\.?|stk\.?|st\.?|m|kg|set)\s+([\d.,]+)\s+([\d.,]+)$/i;
const STEPAN_STOP = /^(Net|Total|Subtotal|\+ \d+ ?% VAT|Shipment|Terms of)/i;

export const STEPAN: Template = {
  id: "stepan",
  supplier: "Stepan GmbH",
  layout: "Stepan offer",
  fingerprint: ["Stepan GmbH", "Art.No."],
  fields: [
    { field: "doc_no", re: /^Offer\s+(\S+)/m, fallback: "" },
    { field: "doc_date", re: /Vienna,\s*(\d{2}\.\d{2}\.\d{4})/, fallback: "" },
    { field: "valid_until", re: /Offer validity:\s*(.+)/ },
    { field: "delivery_text", re: /Delivery time:\s*(.+)/i },
    { field: "currency", re: /Item\s+Art\.No\.\s+Description\s+Quantity\s+([A-Z]{3})/, fallback: "EUR" },
    { field: "items_total", re: /^Net\s+([\d.,]+)/m, as: "num", fallback: null },
    { field: "final_amount", re: /Offer amount [A-Z]{3}\s+([\d.,]+)/, as: "num", fallback: null },
  ],
  lines(doc, { text }) {
    // validity "30 Days" -> date from the offer date
    if (doc.valid_until) {
      const days = deliveryToDays(doc.valid_until);
      const d0 = parseDmy(doc.doc_date);
      if (days && doc.doc_date && d0)
        doc.valid_until = `${formatDmy(new Date(d0.getTime() + days * 86_400_000))} (${doc.valid_until})`;
    }
    let cur: QuoteLine | null = null;
    let extra: string[] = [];
    const close = () => {
      if (!cur) return;
      const desc = [cur.description];
      for (const x of extra) {
        if (
          !cur.manufacturer_part_no &&
          /^[A-Z0-9][A-Z0-9\-./]{4,}$/.test(x) &&
          /\d/.test(x) &&
          /[A-Z]/.test(x)
        )
          cur.manufacturer_part_no = x; // e.g. KQG2L12-02S
        else if (!cur.manufacturer_part_no) desc.push(x); // continuation of the short description
      }
      cur.description = desc.join(" ");
      cur.long_text = [cur.description, ...extra.filter((x) => !desc.includes(x))].join(" | ");
    };
    for (const raw of text.split(/\r?\n/)) {
      const s = raw.trim();
      const mi = STEPAN_ITEM.exec(s);
      if (mi) {
        close();
        cur = newLine({
          item: mi[1]!,
          supplier_part_no: mi[2]!,
          description: mi[3]!.trim(),
          qty: num(mi[4]),
          unit: mi[5]!.replace(/\.+$/, "").toUpperCase().replace(/PCS/g, "PC"),
          unit_price: num(mi[6]),
          line_value: num(mi[7]),
        });
        extra = [];
        doc.lines.push(cur);
        continue;
      }
      if (cur) {
        if (STEPAN_STOP.test(s)) {
          close();
          cur = null;
        } else if (s) extra.push(s);
      }
    }
    close();
    for (const ln of doc.lines) ln.notes.push("description is German");
  },
};

export const TEMPLATES: Template[] = [STEPAN];

/** Which template fits the text (Python dispatcher order); null = general reader. */
export function classify(text: string, templates: readonly Template[] = TEMPLATES): Template | null {
  return templates.find((t) => t.fingerprint.every((f) => text.includes(f))) ?? null;
}

export function runTemplate(t: Template, doc: QuoteDoc, input: ParseInput): void {
  doc.supplier = t.supplier;
  doc.layout = t.layout;
  applyFields(doc, input.text, t.fields);
  t.lines(doc, input);
}
