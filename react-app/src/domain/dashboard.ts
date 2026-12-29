/**
 * Dashboard figures (M6.1, decision 67). Pure functions on plain records with a fixed "today", so every number is
 * unit-tested: the work that is open in the app, what is missing or waiting, quotes with lines to check (tab Today).
 */

export interface DashPart {
  id: string;
  status: string;
  created_at?: string | null;
  modified_at?: string | null;
  submitted_at?: string | null;
  sap_created_at?: string | null;
  sap_system?: string | null;
  manufacturer_name?: string | null;
  use_for?: string | null;
  quote_id?: string | null;
  desc_en?: string | null;
  [k: string]: unknown;
}

export interface DashQuote {
  archived_at?: string | null;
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
  const ts = [p.created_at, p.submitted_at, p.sap_created_at].filter(
    (x): x is string => !!x && !Number.isNaN(time(x)),
  );
  return ts.sort((a, b) => time(a) - time(b))[0] ?? "";
}

/** The tool lines of "Use for": "DSM; ecp, N/A" -> DSM, ECP. */
export const linesOf = (useFor: unknown): string[] => [
  ...new Set(
    String(useFor ?? "")
      .replace(/\bN\/A\b/gi, "")
      .split(/[;,/\n]+/)
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean),
  ),
];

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
    case "ready_for_sap":
      return pick(p.submitted_at, p.modified_at, p.created_at);
    case "in_handover":
      return pick(p.modified_at, p.created_at);
    default:
      return pick(partStart(p), p.modified_at);
  }
}

/** Open parts, longest waiting first, with the key fields still empty. */
export function waiting(parts: readonly DashPart[], today: Date, max = 10): WaitingRow[] {
  const open = new Set(["to_fill", "ready_for_sap", "in_handover"]);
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

/** An open part waits too long after this many days in the same step. */
export const WAIT_LIMIT_DAYS = 5;

export interface OpenFigures {
  toFill: number;
  ready: number;
  /** in a text file, no result from SAP yet */
  sent: number;
  tooLong: number;
  /** empty key fields of the open parts, most first */
  missing: { field: string; count: number }[];
  /** the ones that wait longest */
  waiting: WaitingRow[];
}

/** What is open in the app, for the tab Today. */
export function openFigures(parts: readonly DashPart[], today: Date): OpenFigures {
  const n = (status: string) => parts.filter((p) => p.status === status).length;
  const open = waiting(parts, today, Infinity);
  return {
    toFill: n("to_fill"),
    ready: n("ready_for_sap"),
    sent: n("in_handover"),
    tooLong: open.filter((w) => w.days > WAIT_LIMIT_DAYS).length,
    missing: KEY_FIELDS.map(([, field]) => ({
      field,
      count: open.filter((w) => w.missing.includes(field)).length,
    }))
      .filter((m) => m.count)
      .sort((a, b) => b.count - a.count),
    waiting: open.slice(0, 10),
  };
}

/** Open parts per status that still miss key fields. */
export function missingCount(parts: readonly DashPart[]): number {
  return parts.filter(
    (p) =>
      p.status === "to_fill" && KEY_FIELDS.some(([k]) => p[k] === null || p[k] === undefined || p[k] === ""),
  ).length;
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
    if (q.archived_at) continue;
    const mine = lines.filter((l) => l.quote_id === q.id && !l.part_id);
    const check = mine.filter((l) => l.check === "CHECK").length;
    const errors = mine.filter((l) => l.check === "ERROR").length;
    const doc = Array.isArray(q.issues)
      ? (q.issues as { level?: string }[]).filter((i) => i?.level === "error" || i?.level === "check").length
      : 0;
    if (check + errors + doc)
      out.push({
        id: q.id,
        name: String(q.file_name ?? ""),
        supplier: String(q.supplier_name ?? ""),
        lines: check + errors,
        errors,
        doc,
      });
  }
  return out.sort((a, b) => b.lines + b.doc - (a.lines + a.doc) || a.id.localeCompare(b.id));
}
