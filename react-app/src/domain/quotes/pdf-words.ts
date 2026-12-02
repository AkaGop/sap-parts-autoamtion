/**
 * Extract layer, step 1 (M4.1, ARCHITECTURE section 10): pdf.js text runs -> characters -> words -> lines, built
 * like pdfplumber (`extract_words` / `extract_text`, x / y tolerance 3) so the ported Python readers get the
 * same input. pdf.js gives runs, not single glyphs: glyph positions inside a run are estimated from Helvetica
 * widths scaled to the run width (a few tenths of a point off, far inside the tolerance).
 * Pure functions - the pdf.js call lives in services/pdf-reader.ts.
 */

/** One pdf.js text item: `str`, baseline x / y (from the page bottom), run width, font size. */
export interface RawItem {
  str: string;
  x: number;
  y: number;
  width: number;
  size: number;
}
/** Like a pdfplumber word: x from the left, top / bottom from the top of the page. */
export interface Word {
  text: string;
  x0: number;
  x1: number;
  top: number;
  bottom: number;
}
export interface PageText {
  page: number;
  width: number;
  height: number;
  words: Word[];
  lines: string[];
}

export const X_TOLERANCE = 3;
export const Y_TOLERANCE = 3;
/** Helvetica ascent share of the font size (pdfplumber top = baseline - 0.793 x size for the sample fonts). */
const ASCENT = 0.793;

// Helvetica AFM widths, characters 32..126
const HELV = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556,
  556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278,
  500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469,
  556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500,
  278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
const glyph = (c: string) => {
  const n = c.codePointAt(0)!;
  if (n >= 32 && n <= 126) return HELV[n - 32]!;
  if ("äöüÄÖÜ".includes(c)) return c === c.toLowerCase() ? 556 : 722;
  if (c === "ß") return 611;
  if (c === "°") return 400;
  return 556;
};

interface Char {
  text: string;
  x0: number;
  x1: number;
  top: number;
  bottom: number;
}

export function itemsToChars(items: readonly RawItem[], pageHeight: number): Char[] {
  const out: Char[] = [];
  for (const it of items) {
    const chars = [...it.str];
    if (!chars.length || !(it.width > 0)) continue;
    const total = chars.reduce((s, c) => s + glyph(c), 0);
    const scale = it.width / total;
    const top = pageHeight - it.y - ASCENT * it.size;
    let x = it.x;
    for (const c of chars) {
      const w = glyph(c) * scale;
      if (c.trim()) out.push({ text: c, x0: x, x1: x + w, top, bottom: top + it.size });
      else out.push({ text: " ", x0: x, x1: x + w, top, bottom: top + it.size });
      x += w;
    }
  }
  return out;
}

/** pdfplumber `cluster_objects`: sorted values, a new cluster when the gap to the previous value > tolerance. */
export function clusterBy<T>(objs: readonly T[], key: (o: T) => number, tol: number): T[][] {
  const sorted = [...objs].sort((a, b) => key(a) - key(b));
  const out: T[][] = [];
  let last = -Infinity;
  for (const o of sorted) {
    const v = key(o);
    if (out.length && v - last <= tol) out.at(-1)!.push(o);
    else out.push([o]);
    last = v;
  }
  return out;
}

export function charsToWords(chars: readonly Char[]): Word[] {
  const words: Word[] = [];
  for (const line of clusterBy(chars, (c) => c.top, Y_TOLERANCE)) {
    let cur: Char[] = [];
    const flush = () => {
      if (cur.length)
        words.push({
          text: cur.map((c) => c.text).join(""),
          x0: Math.min(...cur.map((c) => c.x0)),
          x1: Math.max(...cur.map((c) => c.x1)),
          top: Math.min(...cur.map((c) => c.top)),
          bottom: Math.max(...cur.map((c) => c.bottom)),
        });
      cur = [];
    };
    for (const c of [...line].sort((a, b) => a.x0 - b.x0)) {
      if (c.text === " ") {
        flush();
        continue;
      }
      const prev = cur.at(-1);
      if (prev && (c.x0 > prev.x1 + X_TOLERANCE || c.x1 < prev.x0 - X_TOLERANCE)) flush();
      cur.push(c);
    }
    flush();
  }
  return words;
}

/** pdfplumber `extract_text` (no layout): words clustered into lines by top, joined with one space. */
export function wordsToLines(words: readonly Word[]): string[] {
  return clusterBy(words, (w) => w.top, Y_TOLERANCE).map((l) =>
    [...l]
      .sort((a, b) => a.x0 - b.x0)
      .map((w) => w.text)
      .join(" "),
  );
}

export function pageText(page: number, width: number, height: number, items: readonly RawItem[]): PageText {
  const words = charsToWords(itemsToChars(items, height));
  return { page, width, height, words, lines: wordsToLines(words) };
}

/** All pages as one text (pages joined with a line break), like the Python `pdf_text`. */
export const fullText = (pages: readonly PageText[]) => pages.map((p) => p.lines.join("\n")).join("\n");
