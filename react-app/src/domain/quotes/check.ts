/** Document and line checks after reading (Python quote_extractor `check`, same notes; today is passed in). */
import type { QuoteDoc } from "./model";
import { f2 } from "./model";
import { parseDmy, pyRound } from "./normalise";

const DAY = 86_400_000;

export function checkDoc(doc: QuoteDoc, today: Date): void {
  for (const ln of doc.lines) {
    if (!ln.supplier_part_no) ln.notes.push("no part number");
    if (ln.unit_price === null) ln.notes.push("no price");
    if (ln.qty !== null && ln.unit_price !== null && ln.line_value !== null) {
      const calc = pyRound(
        ((ln.qty * ln.unit_price) / (ln.price_per || 1)) * (1 - (ln.discount_pct ?? 0) / 100),
        2,
      );
      if (Math.abs(calc - ln.line_value) > Math.max(0.02, 0.005 * ln.line_value))
        ln.notes.push(`CHECK: qty x price = ${f2(calc)} but line value = ${f2(ln.line_value)}`);
    }
    const n = [...ln.description].length;
    if (n > 40) ln.notes.push(`description ${n} chars (SAP max 40)`);
  }
  const values = doc.lines.map((l) => l.line_value).filter((v): v is number => v !== null);
  if (doc.items_total !== null && values.length) {
    const s = pyRound(
      values.reduce((a, b) => a + b, 0),
      2,
    );
    if (Math.abs(s - doc.items_total) > 0.05)
      doc.notes.push(
        `CHECK: sum of lines ${f2(s)} <> document total ${f2(doc.items_total)} - a line may be missing`,
      );
    else doc.notes.push(`total OK (${f2(s)} = document total)`);
  }
  if (!doc.lines.length) doc.notes.push("CHECK: no lines extracted");
  const t0 = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  // Python strptime("%d.%m.%Y"): one or two digit day / month
  const dm = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(doc.doc_date);
  const d0 = dm ? parseDmy(`${dm[1]!.padStart(2, "0")}.${dm[2]!.padStart(2, "0")}.${dm[3]}`) : null;
  if (d0) {
    const age = Math.round((t0 - d0.getTime()) / DAY);
    if (age > 365)
      doc.notes.push(
        `CHECK: quote is ${Math.floor(age / 30)} months old (${doc.doc_date}) - prices may be outdated`,
      );
  }
  const m = /^(\d{2}\.\d{2}\.\d{4})/.exec(doc.valid_until);
  const v = m ? parseDmy(m[1]) : null;
  if (m && v && v.getTime() < t0) doc.notes.push(`CHECK: validity expired on ${m[1]}`);
}
