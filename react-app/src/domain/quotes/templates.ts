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

// ---------------------------------------------------------------- SCHMID SAP quotation
const SCHMID_HEAD = /^(\d{6})\s+(\S+)\s+(.+)$/;
const SCHMID_QTY =
  /^([\d.,]+)\s+([A-Za-z]{1,4})\s+([\d.,]+)\s+([A-Z]{3})\s+ea\.\s+([\d.,]+)\s+([A-Za-z]{1,4})\s+([\d.,]+)$/;

export const SCHMID: Template = {
  id: "schmid",
  supplier: "SCHMID Group (Gebr. SCHMID GmbH)",
  layout: "SCHMID SAP quotation",
  fingerprint: ["SCHMID", "Doc.No./Date"],
  fields: [
    { field: "currency", re: /Value in ([A-Z]{3})/, fallback: "EUR" },
    { field: "discount_pct", re: /Cust\. discount\s+([\d.,]+)-?\s*%/, as: "num" },
    { field: "items_total", re: /Items total\s+([\d.,]+)/, as: "num", fallback: null },
    { field: "final_amount", re: /Final amount\s+([\d.,]+)/, as: "num", fallback: null },
  ],
  lines(doc, { text }) {
    const m =
      /Doc\.No\.\/Date.*?\n\s*(\d+)\s*\/\s*(\d{2}\.\d{2}\.\d{4})\s+(.*?)\s+(\d{2}\.\d{2}\.\d{4})\s+to\s+(\d{2}\.\d{2}\.\d{4})/s.exec(
        text,
      );
    if (m) [doc.doc_no, doc.doc_date, doc.delivery_text, doc.valid_until] = [m[1]!, m[2]!, m[3]!, m[5]!];
    let cur: QuoteLine | null = null;
    for (const raw of text.split(/\r?\n/)) {
      const s = raw.trim();
      const mh = SCHMID_HEAD.exec(s);
      if (mh) {
        cur = newLine({
          item: mh[1]!.replace(/^0+/, "") || mh[1]!,
          supplier_part_no: mh[2]!,
          description: mh[3]!.trim(),
        });
        doc.lines.push(cur);
        continue;
      }
      const mq = SCHMID_QTY.exec(s);
      if (mq && cur && cur.qty === null) {
        cur.qty = num(mq[1]);
        cur.unit = mq[2]!.toUpperCase();
        cur.unit_price = num(mq[3]);
        cur.price_per = num(mq[5]) || 1;
        cur.line_value = num(mq[7]);
        if (mq[4] !== doc.currency) cur.notes.push(`line currency ${mq[4]}`);
        continue;
      }
      const mc = /Customer material no\.\s*(\d+)/.exec(s);
      if (mc && cur) cur.customer_material_no = mc[1]!;
    }
    for (const ln of doc.lines) ln.manufacturer_part_no = ln.supplier_part_no; // SCHMID is the manufacturer
  },
};

// ---------------------------------------------------------------- Hirata parts price list (word positions)
export const HIRATA: Template = {
  id: "hirata",
  supplier: "Hirata Corporation",
  layout: "Hirata parts price list",
  fingerprint: ["Model Number", "MOQ"],
  fields: [{ field: "doc_no", re: /Ref\.\s*No:\s*(\S+)/, fallback: "" }],
  lines(doc, { text, words }) {
    const d = /Date:\s*(\d{4})\/(\d{2})\/(\d{2})/.exec(text);
    doc.doc_date = d ? `${d[3]}.${d[2]}.${d[1]}` : "";
    doc.currency = /Japanese Yen|JPY/i.test(text) ? "JPY" : "";
    if (!doc.currency) doc.notes.push("currency not stated - check");
    const ship = /shipping term is ([^.]+)/i.exec(text);
    if (ship) doc.notes.push(`Incoterm: ${ship[1]!.trim()}`);
    doc.notes.push("price list: no quantities - MOQ given instead");

    let noX: number | null = null;
    for (const pageWords of words) {
      const hdr = pageWords.filter((w) => w.text === "No.");
      if (hdr.length) noX = hdr[0]!.x0;
      if (noX === null) continue;
      const stars = pageWords.filter((w) => w.text === "*");
      const clustered: Word[][] = [];
      for (const w of pageWords.filter((x) => x.text !== "*").sort((a, b) => a.top - b.top)) {
        const last = clustered.at(-1);
        if (last && Math.abs(w.top - last[0]!.top) <= 3) last.push(w);
        else clustered.push([w]);
      }
      for (const rowWords of clustered) {
        const ws = [...rowWords].sort((a, b) => a.x0 - b.x0);
        const cat = ws.filter((w) => w.x1 < noX! - 2);
        const rest = ws.filter((w) => w.x1 >= noX! - 2);
        if (!cat.length || rest.length < 4) continue;
        if (!/^[0-9A-Z]{2}$/.test(rest[0]!.text)) continue;
        const moqW = rest.at(-1)!;
        const priceW = rest.at(-2)!;
        if (!/^[\d,]+\*?$/.test(moqW.text) || !/^[\d,]+$/.test(priceW.text)) continue;
        const mid = rest.slice(1, -2);
        let best: [number, number] = [0, -1];
        for (let i = 0; i < mid.length - 1; i++) {
          const g = mid[i + 1]!.x0 - mid[i]!.x1;
          if (i === 0 || g > best[0] || (g === best[0] && i > best[1])) best = [g, i];
        }
        let split = best[1];
        if (best[0] < 8) split = mid.length - 2; // no clear gap - last word is the model
        const name = mid
          .slice(0, split + 1)
          .map((w) => w.text)
          .join(" ");
        const model = mid
          .slice(split + 1)
          .map((w) => w.text)
          .join(" ");
        const ln = newLine({
          item: rest[0]!.text,
          category: cat.map((w) => w.text).join(" "),
          description: name,
          supplier_part_no: model,
          manufacturer_part_no: model,
          unit_price: num(priceW.text, "en"),
          moq: num(moqW.text, "en"),
          unit: "PC",
        });
        if (
          moqW.text.endsWith("*") ||
          stars.some((w) => Math.abs(w.x0 - moqW.x1) < 30 && w.top - moqW.top > 0 && w.top - moqW.top < 14)
        )
          ln.notes.push("MOQ set by manufacturer (*)");
        // eslint-disable-next-line no-control-regex -- non-ASCII test, as in Python
        if (/[^\x00-\x7F]/.test(model))
          ln.notes.push("model number contains Japanese characters - ask supplier for the Latin part number");
        doc.lines.push(ln);
      }
    }
  },
};

/** Python dispatcher order. */
export const TEMPLATES: Template[] = [SCHMID, STEPAN, HIRATA];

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
