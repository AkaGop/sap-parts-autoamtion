/**
 * Quote reading pipeline (M4.2, ARCHITECTURE section 10): text + words -> classify -> template or general
 * reader -> checks. Python `extract` without the local AI step (decision 55: no AI in M365 without premium).
 */
import { checkDoc } from "./check";
import { newDoc, type QuoteDoc } from "./model";
import { deliveryToDays } from "./normalise";
import { fullText, type PageText } from "./pdf-words";
import { classify, runTemplate, TEMPLATES, type ParseInput, type Template } from "./templates";

export interface ExtractOptions {
  today: Date;
  templates?: readonly Template[];
  /** general reader for unknown layouts (M4.3) */
  generic?: (doc: QuoteDoc, input: ParseInput) => void;
}

export function extractFromText(file: string, input: ParseInput, opts: ExtractOptions): QuoteDoc {
  const doc = newDoc(file);
  if (input.text.trim().length < 50) {
    doc.notes.push("no text in PDF (scanned image?) - needs OCR, not extracted");
    return doc;
  }
  const t = classify(input.text, opts.templates ?? TEMPLATES);
  if (t) runTemplate(t, doc, input);
  else {
    try {
      opts.generic?.(doc, input);
    } catch (e) {
      doc.notes.push(`general reader failed: ${e instanceof Error ? e.message : String(e)}`);
      doc.lines = [];
    }
    if (!doc.lines.length) {
      doc.layout = "UNKNOWN layout";
      doc.notes.push("no quote table found - please send this PDF so the reader can learn the layout");
    }
  }
  if (doc.delivery_text && doc.delivery_days === null) doc.delivery_days = deliveryToDays(doc.delivery_text);
  checkDoc(doc, opts.today);
  return doc;
}

export function extractFromPages(file: string, pages: readonly PageText[], opts: ExtractOptions): QuoteDoc {
  return extractFromText(file, { text: fullText(pages), words: pages.map((p) => p.words) }, opts);
}
