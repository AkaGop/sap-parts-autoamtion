/** Figures of the dashboard tabs that need more than the parts themselves: quotes, periods, offers (decision 128). */
import type { StatLine, StatQuote } from "./analytics";
import { linesOf } from "./dashboard";
import {
  byCost,
  cents,
  costOf,
  groupParts,
  hasMinStock,
  nameKey,
  type ListGroup,
  type ListPart,
} from "./list-stats";

/** One filter for all tabs. */
export interface DashFilter {
  /** null = all years */
  year: number | null;
  /** the parts created in C48 count too */
  tests: boolean;
}

const inYear = (date: string, year: number | null) => year === null || date.startsWith(`${year}-`);

export const partsFor = (parts: readonly ListPart[], f: DashFilter): ListPart[] =>
  parts.filter((p) => (f.tests || !p.test) && inYear(p.date, f.year));

export const quoteDay = (q: StatQuote) => String(q.quote_date || q.created_at || "").slice(0, 10);

/** Newest first. */
export const yearsOf = (dates: readonly string[]): number[] =>
  [...new Set(dates.filter(Boolean).map((d) => Number(d.slice(0, 4))))].sort((a, b) => b - a);

/** The months of a year, or every year from the first to the last date. */
export function periodsOf(dates: readonly string[], year: number | null): string[] {
  if (year !== null) return Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
  const years = yearsOf(dates);
  const [last, first] = [years[0], years.at(-1)];
  return first === undefined ? [] : Array.from({ length: last! - first + 1 }, (_, i) => String(first + i));
}

/** Sum of a value per period; a period without anything is 0. */
export function perPeriodSum(
  items: readonly { date: string; value: number }[],
  periods: readonly string[],
): number[] {
  const sums = new Map(periods.map((p) => [p, 0]));
  const length = periods[0]?.length ?? 0;
  for (const { date, value } of items) {
    const p = date.slice(0, length);
    if (sums.has(p)) sums.set(p, sums.get(p)! + value);
  }
  return periods.map((p) => cents(sums.get(p)!));
}

export interface QuoteValue {
  date: string;
  supplier: string;
  /** EUR of its lines */
  value: number;
}

/** The quotes of the filter; `withoutRate` = lines with a price but no exchange rate when the quote was read. */
export function quoteValues(
  quotes: readonly StatQuote[],
  lines: readonly StatLine[],
  year: number | null,
): { quotes: QuoteValue[]; withoutRate: number } {
  const mine = new Map(
    quotes
      .filter((q) => inYear(quoteDay(q), year))
      .map((q): [string, QuoteValue] => [
        q.id,
        { date: quoteDay(q), supplier: q.supplier_name?.trim() ?? "", value: 0 },
      ]),
  );
  let withoutRate = 0;
  for (const l of lines) {
    const q = mine.get(l.quote_id);
    if (!q) continue;
    if (typeof l.net_price_eur === "number") q.value += l.net_price_eur * (l.qty ?? 1);
    else if (l.unit_price) withoutRate++;
  }
  return { quotes: [...mine.values()].map((q) => ({ ...q, value: cents(q.value) })), withoutRate };
}

export interface SupplierRow extends ListGroup {
  /** the machine manufacturers its parts are for, most parts first */
  machines: string[];
  /** days of its slowest part */
  longest: number | null;
  /** EUR per piece */
  averagePrice: number | null;
  quotes: number;
  quoted: number;
  /** first part or quote of all years, YYYY-MM */
  since: string;
}

/**
 * Every supplier with parts or quotes, highest costs first. `all` = the parts and quotes of all years, they say when
 * a supplier was seen first.
 */
export function supplierRows(
  parts: readonly ListPart[],
  quotes: readonly QuoteValue[],
  all: { parts: readonly ListPart[]; quotes: readonly StatQuote[] },
): SupplierRow[] {
  const first = new Map<string, string>();
  const seen = (name: string, date: string) => {
    const key = nameKey(name);
    if (date && (!first.has(key) || date < first.get(key)!)) first.set(key, date);
  };
  for (const p of all.parts) seen(p.supplier, p.date);
  for (const q of all.quotes) seen(q.supplier_name ?? "", quoteDay(q));
  const partsOf = new Map<string, ListPart[]>();
  for (const p of parts) {
    const key = nameKey(p.supplier);
    const list = partsOf.get(key);
    if (list) list.push(p);
    else partsOf.set(key, [p]);
  }
  const rows = new Map<string, SupplierRow>();
  const more = (key: string) => {
    const mine = partsOf.get(key) ?? [];
    const days = mine.flatMap((p) => (p.days === null ? [] : [p.days]));
    return {
      machines: groupParts(mine, "machine")
        .filter((g) => g.name)
        .sort((a, b) => b.parts - a.parts)
        .map((g) => g.name),
      longest: days.length ? Math.max(...days) : null,
      averagePrice: averagePrice(mine),
      quotes: 0,
      quoted: 0,
      since: first.get(key)?.slice(0, 7) ?? "",
    };
  };
  for (const g of groupParts(parts, "supplier")) rows.set(g.key, { ...g, ...more(g.key) });
  for (const q of quotes) {
    const key = nameKey(q.supplier);
    let r = rows.get(key);
    if (!r) {
      r = {
        key,
        name: q.supplier,
        parts: 0,
        partsShare: 0,
        cost: 0,
        costShare: 0,
        days: null,
        late: 0,
        stock: 0,
        ...more(key),
      };
      rows.set(key, r);
    }
    r.quotes++;
    r.quoted = cents(r.quoted + q.value);
  }
  return [...rows.values()];
}

/** The most expensive parts that together make this much of all costs. */
export const MAIN_SHARE = 80;
export function mainCostParts(parts: readonly ListPart[]): ListPart[] {
  const goal = (costOf(parts) * MAIN_SHARE) / 100;
  const out: ListPart[] = [];
  let sum = 0;
  for (const p of parts.filter((x) => x.cost).sort(byCost)) {
    if (sum >= goal) break;
    sum += p.cost!;
    out.push(p);
  }
  return out;
}

export const inPeriod = (p: ListPart, period: string) => p.date.startsWith(period);

/** Delivery time in steps. */
export const DELIVERY_STEPS: readonly [from: number, to: number][] = [
  [0, 14],
  [15, 30],
  [31, 60],
  [61, 90],
  [91, Infinity],
];
export const inStep = (p: ListPart, step: number) =>
  p.days !== null && DELIVERY_STEPS.findIndex(([, to]) => Math.ceil(p.days!) <= to) === step;
/** Parts per delivery step: a minimum stock covers the long ones. */
export const deliverySteps = (parts: readonly ListPart[]): { stock: number; none: number }[] =>
  DELIVERY_STEPS.map((_, i) => {
    const mine = parts.filter((p) => inStep(p, i));
    const stock = mine.filter(hasMinStock).length;
    return { stock, none: mine.length - stock };
  });

export const hasLine = (p: ListPart, line: string) => linesOf(p.lines).includes(line);

/** Costs per tool line, highest first; a part counts for every line it names. */
export function perLine(parts: readonly ListPart[]): { name: string; parts: number; cost: number }[] {
  const lines = new Map<string, { name: string; parts: number; cost: number }>();
  for (const p of parts)
    for (const name of linesOf(p.lines)) {
      const line = lines.get(name) ?? { name, parts: 0, cost: 0 };
      line.parts++;
      line.cost = cents(line.cost + (p.cost ?? 0));
      lines.set(name, line);
    }
  return [...lines.values()].sort((a, b) => b.cost - a.cost || a.name.localeCompare(b.name));
}

export const averagePrice = (parts: readonly ListPart[]): number | null => {
  const prices = parts.flatMap((p) => (p.each === null ? [] : [p.each]));
  return prices.length ? cents(prices.reduce((a, b) => a + b, 0) / prices.length) : null;
};

/**
 * The prices of the spare part list as offers, to compare them with the quotes. Left out: a part whose quote is in the
 * app (it would count twice), and a "number" one supplier uses for several parts: it is a size, like 3x15mm.
 */
export function listOffers(parts: readonly ListPart[]): { quotes: StatQuote[]; lines: StatLine[] } {
  const key = (p: ListPart) => `${nameKey(p.supplier)}|${nameKey(p.partNo)}`;
  const times = new Map<string, number>();
  for (const p of parts) times.set(key(p), (times.get(key(p)) ?? 0) + 1);
  const mine = parts.filter((p) => !p.quoted && p.date && p.partNo && p.each && times.get(key(p)) === 1);
  return {
    quotes: mine.map((p) => ({ id: `list:${p.id}`, supplier_name: p.supplier, quote_date: p.date })),
    lines: mine.map((p) => ({
      quote_id: `list:${p.id}`,
      mfr_part_no: p.partNo,
      description: p.description,
      net_price_eur: p.each,
      qty: p.quantity ?? p.moq,
    })),
  };
}

/**
 * Somebody else can offer it too: its manufacturer and the part number there are known, and the supplier is not the
 * manufacturer ("SMC" and "SMC Austria" are the same).
 */
export const canCompare = (p: ListPart) =>
  !!p.manufacturer && !!p.mfrPartNo && !nameKey(p.supplier).startsWith(nameKey(p.manufacturer));

/** The supplier one waits for longest, on average, comes first. */
export const bySlowest = (groups: readonly ListGroup[]): ListGroup[] =>
  groups.filter((g) => g.days !== null).sort((a, b) => b.days! - a.days!);
