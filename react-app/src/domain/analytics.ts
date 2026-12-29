/**
 * Business figures of the dashboard (M15.2, decision 122): days per step and price comparison. Suppliers, costs and numbers
 * of all parts: list-stats.ts and dash-figures.ts. Pure functions on plain records; the page shows what comes out here
 * as charts and tables, the Excel has the same tables.
 */
import { partStart, type DashPart, type DashQuote } from "./dashboard";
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
  sap_system?: string | null;
  /** what SAP said per part: sap-monitor.ts, StoredResult */
  result_rows?: unknown;
}
/** What the filters above the figures leave. */
export interface StatFilter {
  /** null = all years */
  year: number | null;
  /** null = both */
  system: string | null;
}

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

/** Parts SAP took the first time they were sent: created, and no later step failed. */
export function firstTry(runs: readonly StatRun[], f: StatFilter): { ok: number; count: number } {
  const first = new Map<string, boolean>();
  const mine = runs
    .filter((r) => inYear(r.exported_at, f.year) && (f.system === null || r.sap_system === f.system))
    .sort((a, b) => time(a.exported_at) - time(b.exported_at));
  for (const run of mine) {
    if (!Array.isArray(run.result_rows)) continue;
    for (const r of run.result_rows as { part_id: string; outcome: string; partial?: boolean }[])
      if (!first.has(r.part_id)) first.set(r.part_id, r.outcome === "created" && !r.partial);
  }
  return { ok: [...first.values()].filter(Boolean).length, count: first.size };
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
  /** EUR: the quantity of the latest offer at the lowest price instead */
  saving: number;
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
      saving: round((last.eur - low.eur) * (last.line.qty ?? 1), 2),
    });
  }
  return out.sort((a, b) => b.spread - a.spread || a.mfr_part_no.localeCompare(b.mfr_part_no));
}
