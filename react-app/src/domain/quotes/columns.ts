/**
 * Extract layer, step 2 (M4.1): words -> rows -> table header -> columns = the Python general reader's
 * `_rows`, `_role_of`, `_header`, `_assign` (same rules, parity fixture quote_helpers.json).
 */
import { isNum, pyRound } from "./normalise";
import type { Word } from "./pdf-words";

export type ColRole = "item" | "qty" | "unit" | "part" | "desc" | "price" | "disc" | "total";
export type Col = [ColRole, number, number];

export const GEN_ROLES: Record<ColRole, string[]> = {
  item: ["pos", "pos.", "position", "item", "itm", "line", "lfd.", "lfd", "nr", "nr.", "no", "no.", "#"],
  qty: ["menge", "qty", "qty.", "quantity", "anzahl", "stück", "stk", "stk.", "quant.", "amount ordered"],
  unit: ["me", "einheit", "unit", "uom", "u/m", "eh"],
  part: [
    "art.-nr.",
    "art.-nr",
    "art.nr.",
    "artikel",
    "artikelnr.",
    "artikel-nr.",
    "artikelnummer",
    "material",
    "materialnr.",
    "part",
    "part no.",
    "part no",
    "p/n",
    "item no.",
    "teilenummer",
    "teile-nr.",
    "bestellnr.",
    "bestell-nr.",
    "order no.",
    "art.no.",
    "art. no.",
    "sachnummer",
    "model",
    "model no.",
    "product",
    "code",
    "ref.",
    "reference",
    "typ",
    "type",
  ],
  desc: [
    "beschreibung",
    "bezeichnung",
    "description",
    "benennung",
    "text",
    "artikelbezeichnung",
    "designation",
    "leistung",
    "name",
  ],
  price: [
    "einzelpreis",
    "e-preis",
    "ep",
    "unit price",
    "price",
    "preis",
    "stückpreis",
    "preis/einheit",
    "price/unit",
    "listenpreis",
    "list price",
    "unit",
  ],
  disc: ["rabatt", "discount", "rab.", "nachlass", "disc."],
  total: [
    "gesamtpreis",
    "gesamt",
    "total",
    "amount",
    "betrag",
    "line total",
    "wert",
    "gp",
    "summe",
    "net value",
    "netto",
    "net",
    "extended",
    "value",
  ],
};
const DICT_ORDER: ColRole[] = ["item", "qty", "unit", "part", "desc", "price", "disc", "total"];
const SINGLE_ORDER: ColRole[] = ["item", "qty", "part", "desc", "disc", "price", "total", "unit"];

/** Words of one page as rows (top within 3 points of the row's first word), each left to right. */
export function rows(words: readonly Word[], tol = 3): Word[][] {
  const sorted = [...words].sort((a, b) => pyRound(a.top) - pyRound(b.top) || a.x0 - b.x0);
  const out: Word[][] = [];
  for (const w of sorted) {
    const last = out.at(-1);
    if (last && Math.abs(w.top - last[0]!.top) <= tol) last.push(w);
    else out.push([w]);
  }
  return out.map((r) => [...r].sort((a, b) => a.x0 - b.x0));
}

const strip = (s: string) => s.replace(/^:+|:+$/g, "");
export function roleOf(token: string, next = ""): [ColRole | null, number] {
  const t = strip(token.toLowerCase());
  const two = next ? `${t} ${strip(next.toLowerCase())}` : "";
  if (two) for (const r of DICT_ORDER) if (GEN_ROLES[r].includes(two)) return [r, 2];
  for (const r of SINGLE_ORDER) if (GEN_ROLES[r].includes(t)) return [r, 1];
  return [null, 1];
}

/** -> columns if this row looks like a table header (>= 3 roles incl. price / total and desc / part). */
export function header(row: readonly Word[]): Col[] | null {
  const cols: Col[] = [];
  let i = 0;
  while (i < row.length) {
    const [found, used] = roleOf(row[i]!.text, i + 1 < row.length ? row[i + 1]!.text : "");
    let role = found;
    if (role) {
      const x0 = row[i]!.x0;
      const x1 = row[i + used - 1]!.x1;
      if (role === "price" && cols.some((c) => c[0] === "price")) role = "total";
      if (role === "unit" && cols.some((c) => c[0] === "price") && row[i]!.text.toLowerCase() === "unit")
        role = null;
      if (role) cols.push([role, x0, x1]);
    }
    i += used;
  }
  const roles = new Set(cols.map((c) => c[0]));
  if (
    roles.size >= 3 &&
    (roles.has("price") || roles.has("total")) &&
    (roles.has("desc") || roles.has("part"))
  )
    return cols;
  return null;
}

const minBy = <T>(xs: readonly T[], f: (x: T) => number) => xs.reduce((b, x) => (f(x) < f(b) ? x : b));

/** Distributes the words of one row to the header columns (text by left edge, numbers by right edge). */
export function assign(row: readonly Word[], cols: readonly Col[]): Partial<Record<ColRole, string[]>> {
  const out: Partial<Record<ColRole, string[]>> = {};
  const lefts = [...cols].sort((a, b) => a[1] - b[1]);
  const numeric = cols.filter((c) => ["qty", "price", "disc", "total"].includes(c[0]));
  for (const w of row) {
    const t = w.text;
    let role: ColRole;
    if (isNum(t) && numeric.length && w.x0 > lefts[0]![1] + 5) {
      const cx = w.x1;
      role = minBy(numeric, (c) =>
        Math.min(Math.abs(cx - c[2]), Math.abs((w.x0 + w.x1) / 2 - (c[1] + c[2]) / 2)),
      )[0];
      const textCols = lefts.filter((c) => ["part", "desc", "item"].includes(c[0]));
      const fits = textCols.filter((c) => c[1] - 4 <= w.x0);
      const bestText = fits.length ? fits.reduce((b, c) => (c[1] > b[1] ? c : b)) : null;
      const nearest = minBy(numeric, (c) => Math.abs(cx - c[2]));
      if (bestText && Math.abs(cx - nearest[2]) > 60 && bestText[1] > lefts[0]![1]) role = bestText[0];
    } else {
      const cands = lefts.filter((c) => c[1] - 6 <= w.x0);
      role = (cands.length ? cands.at(-1)! : lefts[0]!)[0];
      if (["price", "disc", "total"].includes(role) && !isNum(t))
        role = /^[A-Za-zäöü.]{1,6}$/.test(t) ? "unit" : "desc";
    }
    (out[role] ??= []).push(t);
  }
  return out;
}
