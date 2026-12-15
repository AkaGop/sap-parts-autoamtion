/**
 * SAP Monitor (M9.7, decision 90): what happened to the parts in SAP. A run = one request file of Create in SAP.
 * The results are kept per run (handovers.result_rows); runs from before M9.7 have none, so their rows are worked
 * out from the parts (no seconds). A part sent twice has one row per run; only its last one counts in the tiles.
 */
export type MonitorOutcome = "waiting" | "created" | "duplicate" | "failed";
export const MONITOR_OUTCOMES: MonitorOutcome[] = ["waiting", "created", "duplicate", "failed"];

/** Longest message kept per part, so that a run of 200 parts still fits into one SharePoint field. */
export const MAX_MESSAGE = 200;

export interface StoredResult {
  part_id: string;
  name: string;
  outcome: "created" | "duplicate" | "failed";
  matnr: string;
  /** created, but a later step failed (PARTIAL) */
  partial: boolean;
  main: string;
  new: string;
  unv: string;
  message: string;
  /** ISO */
  time: string;
  seconds: number | null;
  /** SAP number or "Not created" typed in the app */
  by_hand?: boolean;
}

export interface MonitorRun {
  id: string;
  sap_system?: string | null;
  part_ids?: unknown;
  file_name?: string | null;
  exported_by?: string | null;
  exported_at?: string | null;
  result_rows?: unknown;
  content?: string | null;
}

export interface MonitorPart {
  id: string;
  status: string;
  sap_system?: string | null;
  handover_batch_id?: string | null;
  mfr_part_no?: string | null;
  sap_matnr?: string | null;
  sap_main?: string | null;
  sap_new?: string | null;
  sap_unv?: string | null;
  sap_message?: string | null;
  sap_created_at?: string | null;
}

export interface MonitorRow extends Omit<StoredResult, "outcome"> {
  outcome: MonitorOutcome;
  /** "" = not sent in a file (number typed by hand) */
  run: string;
  system: string;
  part_no: string;
  /** the part's last row: the one that counts when all runs are shown */
  last: boolean;
}

const STEP: Record<string, string> = { ok: "OK", failed: "ERROR" };

function fromPart(p: MonitorPart, name: string, outcome: MonitorOutcome): Omit<MonitorRow, "run" | "last"> {
  const created = outcome === "created";
  const step = (v: string | null | undefined) => (created ? (STEP[v ?? ""] ?? "") : "");
  return {
    part_id: p.id,
    name,
    outcome,
    system: p.sap_system ?? "",
    part_no: p.mfr_part_no ?? "",
    matnr: created ? (p.sap_matnr ?? "") : "",
    partial: created && [p.sap_main, p.sap_new, p.sap_unv].includes("failed"),
    main: step(p.sap_main),
    new: step(p.sap_new),
    unv: step(p.sap_unv),
    message: outcome === "waiting" ? "" : (p.sap_message ?? ""),
    time: created ? (p.sap_created_at ?? "") : "",
    seconds: null,
  };
}

/** What the part itself says about its last try, null = it has nothing to do with SAP (yet). */
function outcomeOf(p: MonitorPart): MonitorOutcome | null {
  if (p.status === "in_handover") return "waiting";
  if (p.status === "created") return "created";
  if (p.sap_message) return /^already in sap/i.test(p.sap_message) ? "duplicate" : "failed";
  return null;
}

export function monitorRows(
  runs: readonly MonitorRun[],
  parts: readonly MonitorPart[],
  nameOf: (id: string) => string,
): MonitorRow[] {
  const byId = new Map(parts.map((p) => [p.id, p]));
  const rows: MonitorRow[] = [];
  const last = new Map<string, MonitorRow>();
  const add = (r: Omit<MonitorRow, "last">) => {
    const row = { ...r, last: false };
    rows.push(row);
    last.set(row.part_id, row);
  };
  const ordered = [...runs].sort((a, b) => (a.exported_at ?? "").localeCompare(b.exported_at ?? ""));
  for (const run of ordered) {
    const kept = new Map(
      (Array.isArray(run.result_rows) ? (run.result_rows as StoredResult[]) : []).map((r) => [r.part_id, r]),
    );
    for (const id of Array.isArray(run.part_ids) ? run.part_ids.map(String) : []) {
      const p = byId.get(id);
      const k = kept.get(id);
      if (k)
        add({
          ...k,
          run: run.id,
          system: run.sap_system ?? "",
          part_no: p?.mfr_part_no ?? "",
          name: p ? nameOf(id) : k.name,
        });
      else if (p?.handover_batch_id === run.id) {
        const o = outcomeOf(p);
        if (o) add({ ...fromPart(p, nameOf(id), o), run: run.id });
      }
    }
  }
  for (const p of parts) {
    const o = outcomeOf(p);
    const l = last.get(p.id);
    // never sent in a file that is kept, or created since its last try
    if (o && p.status !== "cancelled" && (!l || (o === "created" && l.outcome !== "created")))
      add({ ...fromPart(p, nameOf(p.id), o), run: "" });
    const final = last.get(p.id);
    if (final && p.status !== "cancelled") final.last = true;
  }
  // newest first; parts without a time (waiting) come first, those of no kept file after the others
  const rank = (r: MonitorRow) => (r.time ? 2 : r.run ? 0 : 1);
  return rows.reverse().sort((a, b) => rank(a) - rank(b) || b.time.localeCompare(a.time));
}

/** The rows shown: one run with all its parts, or every part once with its last try. */
export const rowsFor = (rows: readonly MonitorRow[], f: { run: string; system: string }) =>
  rows.filter((r) => (f.run ? r.run === f.run : r.last) && (!f.system || r.system === f.system));

export function countOutcomes(rows: readonly MonitorRow[]): Record<MonitorOutcome, number> {
  const n = { waiting: 0, created: 0, duplicate: 0, failed: 0 };
  for (const r of rows) n[r.outcome]++;
  return n;
}

/** The same message for different parts is one reason: SAP numbers and the like in it do not matter. */
export const reasonOf = (message: string) =>
  message
    .replace(/\d{5,}/g, "…")
    .replace(/\s+/g, " ")
    .trim();

export function failReasons(rows: readonly MonitorRow[]): { reason: string; count: number }[] {
  const n = new Map<string, number>();
  for (const r of rows)
    if (r.outcome === "failed") n.set(reasonOf(r.message), (n.get(reasonOf(r.message)) ?? 0) + 1);
  return [...n]
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason));
}

export interface RunSummary extends Record<MonitorOutcome, number> {
  id: string;
  file: string;
  by: string;
  at: string;
  system: string;
  parts: number;
  /** average seconds per part of the script; null = not known */
  seconds: number | null;
}

/** One line per request file, newest first. */
export function runSummaries(runs: readonly MonitorRun[], rows: readonly MonitorRow[]): RunSummary[] {
  return [...runs]
    .sort((a, b) => (b.exported_at ?? "").localeCompare(a.exported_at ?? ""))
    .map((h) => {
      const own = rows.filter((r) => r.run === h.id);
      const secs = own.map((r) => r.seconds).filter((s): s is number => typeof s === "number");
      return {
        id: h.id,
        file: h.file_name ?? "",
        by: h.exported_by ?? "",
        at: h.exported_at ?? "",
        system: h.sap_system ?? "",
        parts: Array.isArray(h.part_ids) ? h.part_ids.length : 0,
        seconds: secs.length ? secs.reduce((a, b) => a + b, 0) / secs.length : null,
        ...countOutcomes(own),
      };
    });
}
