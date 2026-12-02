/**
 * Normalisers for quote values (M4.1 / M4.2) = the Python quote_extractor helpers (`num`, `num_auto`,
 * `delivery_to_days`, `_unit`, `_norm_date`, `_is_num`), same results (parity fixture quote_helpers.json).
 */

/** Python `float()` for the strings that reach it (no underscores / inf / nan in quotes). */
export function pyFloat(s: string): number | null {
  const t = s.trim();
  return /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(t) ? Number(t) : null;
}

/** Python round() - halves to even. */
export function pyRound(x: number, digits = 0): number {
  // Python rounds the exact binary value (11.685 is 11.68500000000000049... -> 11.69); only exact halves go
  // to the even neighbour. toFixed(100) gives that exact decimal expansion.
  const a = Math.abs(x);
  if (!Number.isFinite(x) || a >= 1e15) return x;
  const exact = a.toFixed(100);
  const cut = exact.indexOf(".") + (digits > 0 ? digits + 1 : 0);
  const head = exact.slice(0, cut);
  const rest = exact.slice(exact.indexOf(".") + 1 + digits);
  let r: number;
  if (/^50*$/.test(rest)) {
    const last = Number(head.replace(".", "").slice(-1));
    r = last % 2 === 0 ? Number(head) : Number(head) + 10 ** -digits;
    r = Number(r.toFixed(digits));
  } else r = Number(a.toFixed(digits));
  return x < 0 ? -r : r;
}

/** '1.930,00' (de) / '43,400' (en thousands) / '0,13' -> number (Python `num`). */
export function num(s: unknown, style: "de" | "en" = "de"): number | null {
  if (s === null || s === undefined) return null;
  let t = String(s).trim().replace(/ /g, "").replace(/\*+$/, "").replace(/-+$/, "");
  if (!t || !/\d/.test(t)) return null;
  t = style === "de" ? t.replace(/\./g, "").replace(/,/g, ".") : t.replace(/,/g, "");
  return pyFloat(t);
}

const isDigits = (s: string) => s.length > 0 && /^\d+$/.test(s);

/** Number in German or English format: 1.002,00 / 1,002.00 / 721,44 / 1'002.00 (Python `num_auto`). */
export function numAuto(raw: string | null | undefined): number | null {
  let s = (raw ?? "").trim().replace(/ /g, "").replace(/'/g, "").replace(/-+$/, "").replace(/\*+$/, "");
  s = s.replace(/^(EUR|USD|JPY|CHF|GBP|€|\$|¥|£)/, "").trim();
  if (!s || !/\d/.test(s)) return null;
  if (s.includes(",") && s.includes(".")) {
    s =
      s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(/,/g, ".") : s.replace(/,/g, "");
  } else if (s.includes(",")) {
    const i = s.lastIndexOf(",");
    const head = s.slice(0, i);
    const tail = s.slice(i + 1);
    const thousands =
      tail.length === 3 && isDigits(head.replace(/\./g, "")) && head.length <= 3 && !/,\d{2}$/.test(s);
    s = thousands ? s.replace(/,/g, "") : s.replace(/,/g, ".");
  } else if ((s.match(/\./g) ?? []).length > 1 || /^\d{1,3}\.\d{3}$/.test(s)) {
    s = s.replace(/\./g, "");
  }
  return pyFloat(s);
}

const NUM_RE = /^-?\d{1,3}(?:[.,' ]\d{3})*(?:[.,]\d{1,4})?-?$|^-?\d+(?:[.,]\d{1,4})?-?$/;
export const isNum = (t: string) => NUM_RE.test(t.trim().replace(/ /g, ""));

/** '4 weeks' -> 28, '2-3 Wochen' -> 21, '15 working days' -> 21, '3 months' -> 90 (Python `delivery_to_days`). */
export function deliveryToDays(text: string | null | undefined): number | null {
  const m = (text ?? "")
    .toLowerCase()
    .match(/(\d+)\s*(?:-\s*(\d+))?\s*(week|woche|wk|day|tag|working day|arbeitstag|month|monat)/);
  if (!m) return null;
  const n = Number(m[2] ?? m[1]);
  const unit = m[3]!;
  if (/^(week|woche|wk)/.test(unit)) return n * 7;
  if (/^(month|monat)/.test(unit)) return n * 30;
  if (unit.includes("working") || unit.includes("arbeits")) return pyRound((n * 7) / 5);
  return n;
}

const UNIT_MAP: Record<string, string> = {
  stück: "PC",
  stk: "PC",
  st: "PC",
  pcs: "PC",
  pc: "PC",
  piece: "PC",
  pieces: "PC",
  ea: "PC",
  each: "PC",
  set: "SET",
  satz: "SET",
  m: "M",
  meter: "M",
  kg: "KG",
  paar: "PAA",
  pair: "PAA",
  l: "L",
  rolle: "ROL",
  roll: "ROL",
  "": "",
};
/** 'pcs.' -> PC, 'Satz' -> SET, other units upper case (Python `_unit`). */
export function unitCode(u: string | null | undefined): string {
  const t = (u ?? "").replace(/^[. ]+|[. ]+$/g, "").toLowerCase();
  return UNIT_MAP[t] ?? t.toUpperCase();
}

const pad = (n: number) => String(n).padStart(2, "0");
/** '1/2/26' -> '01.02.2026', '2026-10-30' -> '30.10.2026'; an impossible date stays as written (Python `_norm_date`). */
export function normDate(raw: string): string {
  const s = raw.replace(/[/-]/g, ".");
  const p = s.split(".");
  if (p.length !== 3) return s;
  let [d, m, y] = p as [string, string, string];
  if (p[0]!.length === 4) [y, m, d] = p as [string, string, string];
  if (y.length === 2) y = `20${y}`;
  const [yy, mm, dd] = [Number(y), Number(m), Number(d)];
  const date = new Date(Date.UTC(yy, mm - 1, dd));
  if (
    !Number.isInteger(yy) ||
    !Number.isInteger(mm) ||
    !Number.isInteger(dd) ||
    yy < 1 ||
    date.getUTCMonth() !== mm - 1
  )
    return s;
  return `${pad(dd)}.${pad(mm)}.${yy}`;
}

/** 'DD.MM.YYYY' -> Date (UTC) or null. */
export function parseDmy(s: string | null | undefined): Date | null {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})/.exec(s ?? "");
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1])));
  return d.getUTCDate() === Number(m[1]) ? d : null;
}
export const formatDmy = (d: Date) =>
  `${pad(d.getUTCDate())}.${pad(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`;
/** DD.MM.YYYY -> YYYY-MM-DD ("" when not a date). */
export const dmyToIso = (s: string | null | undefined) => {
  const d = parseDmy(s);
  return d ? d.toISOString().slice(0, 10) : "";
};
