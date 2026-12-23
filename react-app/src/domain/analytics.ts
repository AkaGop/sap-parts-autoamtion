/**
 * Business figures of the dashboard (M15.2, decision 122): time per part, suppliers, number of parts, prices. Pure
 * functions on plain records; the page shows what comes out here as charts and tables, the Excel has the same tables.
 */
import { partStart, topLines, waiting, type DashPart, type DashQuote, type WaitingRow } from "./dashboard";
import { norm } from "./duplicates";

export interface StatPart extends DashPart {
  mfr_part_no?: string | null;
  part_category?: string | null;
}
export interface StatQuote extends DashQuote {
  quote_date?: string | null;
}
export interface StatLine {
  quote_id: string;
  part_id?: string | null;
  mfr_part_no?: string | null;
  description?: string | null;
  qty?: number | null;
  unit_price?: number | null;
  net_price_eur?: number | null;
}
export interface StatRun {
  part_ids?: unknown;
  exported_at?: string | null;
}
/** What the filters above the figures leave. */
export interface StatFilter {
  /** null = all years */
  year: number | null;
  /** null = both */
  system: string | null;
}

/** An open part waits too long after this many days in the same step. */
export const WAIT_LIMIT_DAYS = 5;

const DAY = 86_400_000;
const time = (s: unknown) => (typeof s === "string" && s ? new Date(s).getTime() : NaN);
const known = (n: number) => !Number.isNaN(n);
const yearOf = (s: unknown) => (known(time(s)) ? new Date(s as string).getFullYear() : null);
const inYear = (s: unknown, year: number | null) => known(time(s)) && (year === null || yearOf(s) === year);
const monthOf = (s: unknown) => {
  const d = new Date(s as string);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const round = (n: number, digits: number) => Math.round(n * 10 ** digits) / 10 ** digits;
const ofSystem = (p: StatPart, f: StatFilter) =>
  p.status !== "cancelled" && (f.system === null || p.sap_system === f.system);
const quoteTime = (q: StatQuote) => q.quote_date || q.created_at || "";

export function median(values: readonly number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** The years something happened in, newest first. */
export function statYears(parts: readonly StatPart[], quotes: readonly StatQuote[]): number[] {
  const years = [...parts.flatMap((p) => [partStart(p), p.sap_created_at]), ...quotes.map(quoteTime)].map(
    yearOf,
  );
  return [...new Set(years.filter((y): y is number => y !== null))].sort((a, b) => b - a);
}

/** The 12 months of a year; for all years the last 12 months up to today. */
export function monthsOf(year: number | null, today: Date): string[] {
  const first =
    year === null ? new Date(today.getFullYear(), today.getMonth() - 11, 1) : new Date(year, 0, 1);
  return Array.from({ length: 12 }, (_, i) =>
    monthOf(new Date(first.getFullYear(), first.getMonth() + i, 1).toISOString()),
  );
}

// ------------------------------------------------------------------ time per part

export const STEPS = ["pick", "fill", "send", "sap"] as const;
export type Step = (typeof STEPS)[number];

export interface StepTimes {
  /** parts created in SAP with a known way */
  parts: number;
  /** median days, null = not known */
  total: number | null;
  steps: Record<Step, number | null>;
  slowest: Step | null;
}

interface Way {
  month: string;
  total: number;
  steps: Record<Step, number | null>;
}

/** The last time a part was sent before SAP had it. */
function sentTimes(runs: readonly StatRun[]): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const r of runs) {
    const at = time(r.exported_at);
    if (!known(at) || !Array.isArray(r.part_ids)) continue;
    for (const id of r.part_ids) {
      const list = out.get(String(id));
      if (list) list.push(at);
      else out.set(String(id), [at]);
    }
  }
  return out;
}

const summary = (ways: readonly Way[]): StepTimes => {
  const days = (xs: number[]) => {
    const m = median(xs);
    return m === null ? null : round(m, 1);
  };
  const of = (s: Step) => days(ways.flatMap((w) => (w.steps[s] === null ? [] : [w.steps[s]])));
  const steps = { pick: of("pick"), fill: of("fill"), send: of("send"), sap: of("sap") };
  const slowest = STEPS.reduce<Step | null>(
    (a, b) => ((steps[b] ?? 0) > (a === null ? 0 : (steps[a] ?? 0)) ? b : a),
    null,
  );
  return { parts: ways.length, total: days(ways.map((w) => w.total)), steps, slowest };
};

/**
 * Days of a part from the quote to its SAP number and in each step: quote read -> lines picked (the part was made)
 * -> filled -> sent to SAP -> created. Medians, so one forgotten part does not spoil the figure. A step whose times are
 * not known, or run backwards, is left out.
 */
export function timePerPart(
  parts: readonly StatPart[],
  quotes: readonly StatQuote[],
  runs: readonly StatRun[],
  f: StatFilter,
  today: Date,
): { all: StepTimes; months: (StepTimes & { month: string })[] } {
  const quoteRead = new Map(quotes.map((q) => [q.id, time(q.created_at)]));
  const sent = sentTimes(runs);
  const ways: Way[] = [];
  for (const p of parts) {
    if (p.status !== "created" || !ofSystem(p, f) || !inYear(p.sap_created_at, f.year)) continue;
    const end = time(p.sap_created_at);
    const quote = quoteRead.get(p.quote_id ?? "") ?? NaN;
    const picked = time(partStart(p));
    const filled = time(p.submitted_at);
    const out = Math.max(...(sent.get(p.id) ?? []).filter((x) => x <= end));
    const start = known(quote) && quote <= picked ? quote : picked;
    if (!known(start) || end < start) continue;
    const days = (a: number, b: number) =>
      Number.isFinite(a) && Number.isFinite(b) && b >= a ? (b - a) / DAY : null;
    ways.push({
      month: monthOf(p.sap_created_at),
      total: (end - start) / DAY,
      steps: {
        pick: days(quote, picked),
        fill: days(picked, filled),
        send: days(filled, out),
        sap: days(out, end),
      },
    });
  }
  return {
    all: summary(ways),
    months: monthsOf(f.year, today).map((month) => ({
      month,
      ...summary(ways.filter((w) => w.month === month)),
    })),
  };
}

/** Open parts that wait longer than the limit, longest first. */
export const waitingTooLong = (parts: readonly StatPart[], f: StatFilter, today: Date): WaitingRow[] =>
  waiting(
    parts.filter((p) => ofSystem(p, f)),
    today,
    Infinity,
  ).filter((w) => w.days > WAIT_LIMIT_DAYS);

// ------------------------------------------------------------------ suppliers

export interface SupplierRow {
  supplier: string;
  quotes: number;
  parts: number;
  /** % of all parts */
  share: number;
  /** EUR of the quoted lines */
  value: number;
  /** first quote or part, YYYY-MM */
  since: string;
  /** the first one is in the chosen year */
  isNew: boolean;
}

export interface SupplierStats {
  rows: SupplierRow[];
  months: { month: string; quotes: number; parts: number; value: number }[];
  /** lines with a price but no exchange rate when the quote was read: not in the value */
  withoutRate: number;
}

/** Quotes, parts and quoted value per supplier. A part belongs to the supplier of its quote, else to its manufacturer. */
export function supplierStats(
  parts: readonly StatPart[],
  quotes: readonly StatQuote[],
  lines: readonly StatLine[],
  f: StatFilter,
  today: Date,
): SupplierStats {
  const by = new Map<string, SupplierRow & { first: number }>();
  const months = new Map(
    monthsOf(f.year, today).map((m) => [m, { month: m, quotes: 0, parts: 0, value: 0 }]),
  );
  const row = (name: string, at: string) => {
    const key = name.trim().toUpperCase();
    let r = by.get(key);
    if (!r) {
      r = {
        supplier: name.trim(),
        quotes: 0,
        parts: 0,
        share: 0,
        value: 0,
        since: "",
        isNew: false,
        first: Infinity,
      };
      by.set(key, r);
    }
    if (time(at) < r.first) {
      r.first = time(at);
      r.since = monthOf(at);
    }
    return r;
  };
  const quoteOf = new Map(quotes.map((q) => [q.id, q]));
  for (const q of quotes) {
    if (!q.supplier_name?.trim() || !known(time(quoteTime(q)))) continue;
    const r = row(q.supplier_name, quoteTime(q));
    if (!inYear(quoteTime(q), f.year)) continue;
    r.quotes++;
    const m = months.get(monthOf(quoteTime(q)));
    if (m) m.quotes++;
  }
  let total = 0;
  for (const p of parts) {
    const at = partStart(p);
    const name = quoteOf.get(p.quote_id ?? "")?.supplier_name || p.manufacturer_name || "";
    if (!ofSystem(p, f) || !name.trim() || !at) continue;
    const r = row(name, at);
    if (!inYear(at, f.year)) continue;
    r.parts++;
    total++;
    const m = months.get(monthOf(at));
    if (m) m.parts++;
  }
  let withoutRate = 0;
  for (const l of lines) {
    const q = quoteOf.get(l.quote_id);
    if (!q?.supplier_name?.trim() || !inYear(quoteTime(q), f.year)) continue;
    if (typeof l.net_price_eur !== "number") {
      if (l.unit_price) withoutRate++;
      continue;
    }
    const value = l.net_price_eur * (l.qty ?? 1);
    row(q.supplier_name, quoteTime(q)).value += value;
    const m = months.get(monthOf(quoteTime(q)));
    if (m) m.value += value;
  }
  const rows = [...by.values()]
    .filter((r) => r.quotes || r.parts)
    .map(({ first, ...r }) => ({
      ...r,
      value: round(r.value, 2),
      share: total ? round((r.parts / total) * 100, 1) : 0,
      isNew: f.year !== null && new Date(first).getFullYear() === f.year,
    }))
    .sort((a, b) => b.parts - a.parts || b.quotes - a.quotes || a.supplier.localeCompare(b.supplier));
  return { rows, months: [...months.values()].map((m) => ({ ...m, value: round(m.value, 2) })), withoutRate };
}

// ------------------------------------------------------------------ number of parts

export interface CountRow {
  name: string;
  count: number;
}

export interface PartStats {
  total: number;
  months: { month: string; count: number }[];
  years: { year: number; count: number }[];
  lines: CountRow[];
  types: CountRow[];
  manufacturers: CountRow[];
}

const countBy = (names: readonly string[]): CountRow[] => {
  const m = new Map<string, CountRow>();
  for (const n of names) {
    const name = n.trim();
    const r = m.get(name.toUpperCase());
    if (r) r.count++;
    else m.set(name.toUpperCase(), { name, count: 1 });
  }
  return [...m.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
};

/** Parts created in SAP. A part counts for every tool line it names. An empty name = not filled. */
export function partStats(parts: readonly StatPart[], f: StatFilter, today: Date): PartStats {
  const made = parts.filter((p) => p.status === "created" && ofSystem(p, f) && known(time(p.sap_created_at)));
  const mine = made.filter((p) => inYear(p.sap_created_at, f.year));
  const perMonth = new Map(monthsOf(f.year, today).map((m) => [m, 0]));
  for (const p of mine) {
    const m = monthOf(p.sap_created_at);
    if (perMonth.has(m)) perMonth.set(m, perMonth.get(m)! + 1);
  }
  const perYear = new Map<number, number>();
  for (const p of made)
    perYear.set(yearOf(p.sap_created_at)!, (perYear.get(yearOf(p.sap_created_at)!) ?? 0) + 1);
  return {
    total: mine.length,
    months: [...perMonth].map(([month, count]) => ({ month, count })),
    years: [...perYear].map(([year, count]) => ({ year, count })).sort((a, b) => b.year - a.year),
    lines: topLines(mine, Infinity),
    types: countBy(mine.map((p) => p.part_category ?? "")),
    manufacturers: countBy(mine.map((p) => p.manufacturer_name ?? "")),
  };
}

// ------------------------------------------------------------------ prices

export interface PriceRow {
  mfr_part_no: string;
  description: string;
  offers: number;
  suppliers: number;
  lowest: number;
  lowestBy: string;
  highest: number;
  highestBy: string;
  /** % the highest is above the lowest */
  spread: number;
  latest: number;
  latestAt: string;
  /** % from the first to the latest offer of the supplier of the latest one; null = only one offer */
  change: number | null;
}

/** Shorter part numbers ("1", "A2") are the same by chance. */
const MIN_PART_NO = 4;

/**
 * Parts quoted more than once: who is cheapest and how the price moves. EUR per piece, over all
 * years, biggest difference first.
 */
export function priceComparison(quotes: readonly StatQuote[], lines: readonly StatLine[]): PriceRow[] {
  const quoteOf = new Map(quotes.map((q) => [q.id, q]));
  const by = new Map<string, { line: StatLine; supplier: string; at: string; eur: number }[]>();
  for (const line of lines) {
    const q = quoteOf.get(line.quote_id);
    const key = norm(line.mfr_part_no);
    if (!q || key.length < MIN_PART_NO || !line.net_price_eur || line.net_price_eur < 0) continue;
    const at = quoteTime(q);
    if (!known(time(at))) continue;
    const offer = { line, supplier: q.supplier_name?.trim() ?? "", at, eur: line.net_price_eur };
    const list = by.get(key);
    if (list) list.push(offer);
    else by.set(key, [offer]);
  }
  const out: PriceRow[] = [];
  for (const offers of by.values()) {
    if (offers.length < 2) continue;
    offers.sort((a, b) => time(a.at) - time(b.at));
    const low = offers.reduce((a, b) => (b.eur < a.eur ? b : a));
    const high = offers.reduce((a, b) => (b.eur > a.eur ? b : a));
    const last = offers.at(-1)!;
    const same = offers.filter((o) => o.supplier.toUpperCase() === last.supplier.toUpperCase());
    out.push({
      mfr_part_no: last.line.mfr_part_no ?? "",
      description: last.line.description ?? "",
      offers: offers.length,
      suppliers: new Set(offers.map((o) => o.supplier.toUpperCase())).size,
      lowest: round(low.eur, 2),
      lowestBy: low.supplier,
      highest: round(high.eur, 2),
      highestBy: high.supplier,
      spread: round((high.eur / low.eur - 1) * 100, 1),
      latest: round(last.eur, 2),
      latestAt: last.at.slice(0, 10),
      change: same.length > 1 ? round((last.eur / same[0]!.eur - 1) * 100, 1) : null,
    });
  }
  return out.sort((a, b) => b.spread - a.spread || a.mfr_part_no.localeCompare(b.mfr_part_no));
}
