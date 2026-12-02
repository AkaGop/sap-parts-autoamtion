/**
 * Dashboard figures (M6.1, decision 67). Pure functions on plain records with a fixed "today", so every number is
 * unit-tested: parts per status, new / created in SAP per week or month, top suppliers and lines, what is
 * missing or waiting, quote-to-SAP lead time, quotes with lines to check.
 */
import { PART_STATUSES } from "./schema";

export interface DashPart {
  id: string;
  status: string;
  created_at?: string | null;
  modified_at?: string | null;
  submitted_at?: string | null;
  approved_at?: string | null;
  sap_created_at?: string | null;
  sap_system?: string | null;
  manufacturer_name?: string | null;
  use_for?: string | null;
  quote_id?: string | null;
  desc_en?: string | null;
  [k: string]: unknown;
}

export interface DashQuote {
  id: string;
  file_name?: string | null;
  supplier_name?: string | null;
  created_at?: string | null;
  issues?: unknown;
}

export interface DashLine {
  quote_id: string;
  check?: string | null;
  part_id?: string | null;
}

const DAY = 86_400_000;
const time = (s: string | null | undefined) => {
  if (!s) return NaN;
  return new Date(s).getTime();
};

/**
 * First known time of a part: the earliest of created / submitted / approved / created in SAP (parts loaded from
 * an older tool carry a load time as created_at, later than their workflow dates).
 */
export function partStart(p: DashPart): string {
  const ts = [p.created_at, p.submitted_at, p.approved_at, p.sap_created_at].filter(
    (x): x is string => !!x && !Number.isNaN(time(x)),
  );
  return ts.sort((a, b) => time(a) - time(b))[0] ?? "";
}

/** Parts per status in workflow order (all statuses, also 0). */
export function statusCounts(parts: readonly DashPart[]): { status: string; count: number }[] {
  return PART_STATUSES.map((status) => ({ status, count: parts.filter((p) => p.status === status).length }));
}

export type PeriodUnit = "week" | "month";

/** Monday 00:00 (local) of the week of d. */
export function weekStart(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

/** ISO week number of the (Monday) date. */
export function isoWeek(d: Date): number {
  const t = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  t.setDate(t.getDate() + 3 - ((t.getDay() + 6) % 7)); // Thursday of this week
  const firstThu = new Date(t.getFullYear(), 0, 4);
  return 1 + Math.round(((t.getTime() - firstThu.getTime()) / DAY - 3 + ((firstThu.getDay() + 6) % 7)) / 7);
}

export interface PeriodRow {
  /** "W49" / "2026-12" */
  label: string;
  start: string;
  created: number;
  sap: number;
}

/** New parts and parts created in SAP per week (last n weeks) or month (last n months), oldest first. */
export function perPeriod(parts: readonly DashPart[], unit: PeriodUnit, n: number, today: Date): PeriodRow[] {
  const starts: Date[] = [];
  if (unit === "week") {
    const w = weekStart(today);
    for (let i = n - 1; i >= 0; i--)
      starts.push(new Date(w.getFullYear(), w.getMonth(), w.getDate() - 7 * i));
  } else for (let i = n - 1; i >= 0; i--) starts.push(new Date(today.getFullYear(), today.getMonth() - i, 1));
  const end =
    unit === "week"
      ? new Date(starts.at(-1)!.getFullYear(), starts.at(-1)!.getMonth(), starts.at(-1)!.getDate() + 7)
      : new Date(today.getFullYear(), today.getMonth() + 1, 1);
  const bounds = [...starts.map((d) => d.getTime()), end.getTime()];
  const slot = (s: string | null | undefined) => {
    const t = time(s);
    if (Number.isNaN(t) || t < bounds[0]! || t >= bounds.at(-1)!) return -1;
    let i = 0;
    while (t >= bounds[i + 1]!) i++;
    return i;
  };
  const rows = starts.map((d) => ({
    label:
      unit === "week"
        ? `W${String(isoWeek(d)).padStart(2, "0")}`
        : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
    start: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`,
    created: 0,
    sap: 0,
  }));
  for (const p of parts) {
    if (p.status === "cancelled") continue;
    const a = slot(partStart(p));
    if (a >= 0) rows[a]!.created++;
    const b = p.status === "created" ? slot(p.sap_created_at) : -1;
    if (b >= 0) rows[b]!.sap++;
  }
  return rows;
}

export interface TopRow {
  name: string;
  count: number;
}

/** Most frequent values; the rest folded into "Other" (never more than `max` + 1 rows). */
export function topN(values: readonly string[], max: number): TopRow[] {
  const m = new Map<string, { name: string; count: number }>();
  for (const v of values) {
    const name = v.trim();
    if (!name) continue;
    const k = name.toUpperCase();
    const e = m.get(k) ?? { name, count: 0 };
    e.count++;
    m.set(k, e);
  }
  const sorted = [...m.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const top = sorted.slice(0, max);
  const rest = sorted.slice(max).reduce((s, r) => s + r.count, 0);
  return rest ? [...top, { name: "Other", count: rest }] : top;
}

/** Parts per manufacturer (not cancelled). */
export function topSuppliers(parts: readonly DashPart[], max = 8): TopRow[] {
  return topN(
    parts.filter((p) => p.status !== "cancelled").map((p) => String(p.manufacturer_name ?? "")),
    max,
  );
}

/** Parts per line / name of "Use for" (a part counts once for every line it names; N/A left out). */
export function topLines(parts: readonly DashPart[], max = 8): TopRow[] {
  const vals: string[] = [];
  for (const p of parts) {
    if (p.status === "cancelled") continue;
    const items = new Set(
      String(p.use_for ?? "")
        .replace(/\bN\/A\b/gi, "")
        .split(/[;,/\n]+/)
        .map((s) => s.trim().toUpperCase())
        .filter((s) => s && s !== "N/A"),
    );
    vals.push(...items);
  }
  return topN(vals, max);
}

/** Fields a part needs before SAP (the red checks name the rest). */
export const KEY_FIELDS: readonly [string, string][] = [
  ["desc_de", "Description DE"],
  ["material_group", "Material group"],
  ["class_name", "Class"],
  ["mfr_part_no", "Mfr part no."],
  ["manufacturer_no", "Supplier no."],
  ["country_origin", "Country"],
  ["price", "Price"],
];

export interface WaitingRow {
  id: string;
  desc_en: string;
  status: string;
  /** when the part entered its status */
  since: string;
  days: number;
  missing: string[];
}

/** When the part entered its current status (best known time). */
export function statusSince(p: DashPart): string {
  const pick = (...xs: (string | null | undefined)[]) => xs.find((x) => x && !Number.isNaN(time(x))) ?? "";
  switch (p.status) {
    case "ready_for_check":
      return pick(p.submitted_at, p.modified_at, p.created_at);
    case "ready_for_sap":
      return pick(p.approved_at, p.submitted_at, p.modified_at, p.created_at);
    case "in_handover":
      return pick(p.modified_at, p.approved_at, p.created_at);
    default:
      return pick(partStart(p), p.modified_at);
  }
}

/** Open parts, longest waiting first, with the key fields still empty. */
export function waiting(parts: readonly DashPart[], today: Date, max = 10): WaitingRow[] {
  const open = new Set(["to_fill", "ready_for_check", "ready_for_sap", "in_handover"]);
  return parts
    .filter((p) => open.has(p.status))
    .map((p) => {
      const since = statusSince(p);
      const t = time(since);
      return {
        id: p.id,
        desc_en: String(p.desc_en ?? ""),
        status: p.status,
        since,
        days: Number.isNaN(t) ? 0 : Math.max(0, Math.floor((today.getTime() - t) / DAY)),
        missing: KEY_FIELDS.filter(([k]) => p[k] === null || p[k] === undefined || p[k] === "").map(
          ([, l]) => l,
        ),
      };
    })
    .sort((a, b) => b.days - a.days || a.id.localeCompare(b.id))
    .slice(0, max);
}

/** Open parts per status that still miss key fields. */
export function missingCount(parts: readonly DashPart[]): number {
  return parts.filter(
    (p) =>
      ["to_fill", "ready_for_check"].includes(p.status) &&
      KEY_FIELDS.some(([k]) => p[k] === null || p[k] === undefined || p[k] === ""),
  ).length;
}

export const LEAD_BUCKETS: readonly [string, number][] = [
  ["0-7 days", 7],
  ["8-14 days", 14],
  ["15-30 days", 30],
  ["31-60 days", 60],
  ["over 60 days", Infinity],
];

export interface LeadTime {
  count: number;
  median: number | null;
  average: number | null;
  max: number | null;
  buckets: { label: string; count: number }[];
  /** parts counted from the quote upload (the others from the part's creation) */
  fromQuote: number;
}

/** Days from the quote upload (or the part's creation without a quote) to "created in SAP". */
export function leadTime(parts: readonly DashPart[], quotes: readonly DashQuote[]): LeadTime {
  const qTime = new Map(quotes.map((q) => [q.id, time(q.created_at)]));
  const days: number[] = [];
  let fromQuote = 0;
  for (const p of parts) {
    if (p.status !== "created") continue;
    const end = time(p.sap_created_at);
    const q = p.quote_id ? qTime.get(p.quote_id) : undefined;
    const start = q !== undefined && !Number.isNaN(q) ? q : time(partStart(p));
    if (Number.isNaN(end) || Number.isNaN(start) || end < start) continue;
    if (q !== undefined && !Number.isNaN(q)) fromQuote++;
    days.push((end - start) / DAY);
  }
  days.sort((a, b) => a - b);
  const r1 = (x: number) => Math.round(x * 10) / 10;
  const mid = days.length
    ? days.length % 2
      ? days[(days.length - 1) / 2]!
      : (days[days.length / 2 - 1]! + days[days.length / 2]!) / 2
    : null;
  const buckets = LEAD_BUCKETS.map(([label]) => ({ label, count: 0 }));
  for (const d of days) buckets[LEAD_BUCKETS.findIndex(([, upTo]) => Math.ceil(d) <= upTo)]!.count++;
  return {
    count: days.length,
    median: mid === null ? null : r1(mid),
    average: days.length ? r1(days.reduce((s, d) => s + d, 0) / days.length) : null,
    max: days.length ? r1(days.at(-1)!) : null,
    buckets,
    fromQuote,
  };
}

export interface QuoteCheckRow {
  id: string;
  name: string;
  supplier: string;
  /** lines with CHECK / ERROR that have no part yet */
  lines: number;
  errors: number;
  /** document-level checks (error / check) */
  doc: number;
}

/** Quotes that still have lines to check (CHECK / ERROR without a part) or document checks, most first. */
export function quotesToCheck(quotes: readonly DashQuote[], lines: readonly DashLine[]): QuoteCheckRow[] {
  const out: QuoteCheckRow[] = [];
  for (const q of quotes) {
    const mine = lines.filter((l) => l.quote_id === q.id && !l.part_id);
    const check = mine.filter((l) => l.check === "CHECK").length;
    const errors = mine.filter((l) => l.check === "ERROR").length;
    const doc = Array.isArray(q.issues)
      ? (q.issues as { level?: string }[]).filter((i) => i?.level === "error" || i?.level === "check").length
      : 0;
    if (check + errors + doc)
      out.push({
        id: q.id,
        name: String(q.file_name ?? q.id),
        supplier: String(q.supplier_name ?? ""),
        lines: check + errors,
        errors,
        doc,
      });
  }
  return out.sort((a, b) => b.lines + b.doc - (a.lines + a.doc) || a.id.localeCompare(b.id));
}
