/**
 * The figures for management (decision 130): are we safe, and is our money in the right place? Each one has a target,
 * so it says by itself whether something has to be done. Pure; the parts are those of the filter (list-stats.ts).
 */
import { DELIVERY_STEPS, inStep } from "./dash-figures";
import {
  cents,
  groupParts,
  hasMinStock,
  inGroup,
  isLate,
  isRisk,
  stockOf,
  type ListGroup,
  type ListPart,
} from "./list-stats";

/** Parts that arrive within so many days rarely need money on the shelf. */
export const QUICK_DAYS = 30;

export type KpiKey = "covered" | "wait" | "close" | "quick";
export type KpiState = "good" | "watch" | "act";
export type KpiValues = Record<KpiKey, number | null>;

/** `target` reached = good, `watch` still reached = watch, else act. `up` = more is better. */
export const targetsOf = (
  longDays: number,
): Record<KpiKey, { target: number; watch: number; up?: true }> => ({
  covered: { target: 95, watch: 80, up: true },
  wait: { target: longDays, watch: longDays * 1.5 },
  close: { target: 0, watch: 10_000 },
  quick: { target: 40, watch: 60 },
});

export function stateOf(key: KpiKey, value: number | null, longDays: number): KpiState | null {
  if (value === null) return null;
  const { target, watch, up } = targetsOf(longDays)[key];
  const reached = (limit: number) => (up ? value >= limit : value <= limit);
  return reached(target) ? "good" : reached(watch) ? "watch" : "act";
}

const percent = (n: number, of: number) => (of ? Math.round((n / of) * 1000) / 10 : null);

export const isQuick = (p: ListPart) => p.days !== null && p.days <= QUICK_DAYS;
/** It has to be ordered when it breaks, and one knows how long that takes. */
export const mustWait = (p: ListPart) => p.days !== null && !hasMinStock(p);

/** The cheapest smallest order first; without a price last. */
export const byOrder = (a: ListPart, b: ListPart) => (a.order ?? 1e12) - (b.order ?? 1e12);

export function managementKpis(parts: readonly ListPart[]): KpiValues {
  const late = parts.filter(isLate);
  const days = parts.flatMap((p) => (p.days === null ? [] : [hasMinStock(p) ? 0 : p.days]));
  const stock = stockOf(parts);
  return {
    covered: percent(late.filter((p) => !isRisk(p)).length, late.length),
    wait: days.length ? Math.max(...days) : null,
    close: parts.length ? cents(parts.filter(isRisk).reduce((n, p) => n + (p.order ?? 0), 0)) : null,
    quick: percent(stockOf(parts.filter(isQuick)), stock),
  };
}

/** The cheap ones first: how many risks a quarter of the money closes. */
export function cheapRisks(parts: readonly ListPart[]): { count: number; cost: number } {
  const orders = parts.flatMap((p) => (isRisk(p) && p.order ? [p.order] : [])).sort((a, b) => a - b);
  const quarter = orders.reduce((a, b) => a + b, 0) / 4;
  let [count, cost] = [0, 0];
  for (const o of orders) {
    if (cost + o > quarter) break;
    cost += o;
    count++;
  }
  return { count, cost: cents(cost) };
}

/** How long each machine waits when its worst part breaks today, longest first. */
export const waitPerMachine = (parts: readonly ListPart[]): (ListGroup & { wait: number })[] => {
  const open = parts.filter(mustWait);
  return groupParts(open, "machine")
    .map((g) => ({
      ...g,
      wait: Math.max(...open.filter((p) => inGroup(p, "machine", g.key)).map((p) => p.days!)),
    }))
    .sort((a, b) => b.wait - a.wait);
};

/** EUR of the minimum stock per delivery step. */
export const stockPerStep = (parts: readonly ListPart[]): number[] =>
  DELIVERY_STEPS.map((_, i) => stockOf(parts.filter((p) => inStep(p, i))));
