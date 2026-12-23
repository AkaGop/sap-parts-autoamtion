/**
 * SAP Monitor (decisions 90 and 95): what happened to the parts in SAP. A run = one text file for the SAP script.
 * The results are kept per run (handovers.result_rows); runs from before M9.7 have none, so their rows are worked
 * out from the parts (no seconds). A part sent twice has one row per run; `last` marks the one that counts.
 */
import { explain, isCheck, type Finding, type LogInfo } from "./sap-log";
import { ROBOT_STATES } from "./schema";
import { isResultsText } from "./sap-request";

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
  /** the message (and the log) in short findings; missing = kept before M9.9 */
  findings?: Finding[];
}

export interface MonitorRun {
  id: string;
  sap_system?: string | null;
  part_ids?: unknown;
  file_name?: string | null;
  exported_by?: string | null;
  exported_at?: string | null;
  result_rows?: unknown;
  log_info?: unknown;
  archived_at?: string | null;
  robot_state?: string | null;
  robot_started_at?: string | null;
  robot_finished_at?: string | null;
  robot_result?: string | null;
  modified_at?: string | null;
}

/** What the SAP robot did with a run; null = never started (the script by hand). */
export interface RobotInfo {
  state: (typeof ROBOT_STATES)[number];
  started: string;
  finished: string;
  /** waiting: when the app handed the run over */
  since: string;
  /** the flow's message when it failed without a results file */
  message: string;
}

const isRobotState = (s: unknown): s is RobotInfo["state"] => ROBOT_STATES.includes(s as RobotInfo["state"]);

const robotOf = (h: MonitorRun): RobotInfo | null =>
  isRobotState(h.robot_state)
    ? {
        state: h.robot_state,
        started: h.robot_started_at ?? "",
        finished: h.robot_finished_at ?? "",
        since: h.modified_at ?? "",
        message:
          h.robot_state === "failed" && h.robot_result && !isResultsText(h.robot_result)
            ? h.robot_result.trim().slice(0, 500)
            : "",
      }
    : null;

/** The flow takes a waiting run within a minute or two; a part takes the script one to two minutes. */
const TAKE_MINUTES = 15;
const RUN_MINUTES = 30;
const PART_MINUTES = 5;

/** true = the robot does not answer: PC off or locked, nobody signed in, or the flow stopped without a word. */
export function robotSilent(robot: Pick<RobotInfo, "state" | "started" | "since">, parts: number, now: Date) {
  if (robot.state !== "waiting" && robot.state !== "running") return false;
  const from = Date.parse((robot.state === "running" && robot.started) || robot.since);
  const limit = robot.state === "waiting" ? TAKE_MINUTES : RUN_MINUTES + parts * PART_MINUTES;
  return Number.isNaN(from) || now.getTime() - from > limit * 60_000;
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

export interface MonitorRow extends Omit<StoredResult, "outcome" | "findings"> {
  outcome: MonitorOutcome;
  /** "" = not sent in a file (number typed by hand) */
  run: string;
  system: string;
  part_no: string;
  findings: Finding[];
  /** the part's last row: false = it was sent again later */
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
    findings: created ? explain(p.sap_message) : [],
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
          // kept before M9.9: the part still has the whole message
          findings:
            k.findings ??
            (k.outcome === "created"
              ? explain((p?.sap_matnr === k.matnr && p.sap_message) || k.message)
              : []),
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
  return rows;
}

/** The parts of one text file, in its order. */
export const rowsOf = (rows: readonly MonitorRow[], run: string) => rows.filter((r) => r.run === run);

/** Created, but something in SAP needs a look. */
export const needsCheck = (r: Pick<MonitorRow, "outcome" | "partial" | "findings">) =>
  r.outcome === "created" && (r.partial || r.findings.some(isCheck));

export function countOutcomes(rows: readonly MonitorRow[]): Record<MonitorOutcome, number> {
  const n = { waiting: 0, created: 0, duplicate: 0, failed: 0 };
  for (const r of rows) n[r.outcome]++;
  return n;
}

export interface RunSummary extends Record<MonitorOutcome, number> {
  id: string;
  file: string;
  by: string;
  at: string;
  system: string;
  parts: number;
  /** of the created parts */
  toCheck: number;
  /** whole run; without the log the sum of its parts; null = not known */
  seconds: number | null;
  archived: boolean;
  info: LogInfo | null;
  robot: RobotInfo | null;
  rows: MonitorRow[];
}

/** The runs, newest first. */
export function runSummaries(runs: readonly MonitorRun[], rows: readonly MonitorRow[]): RunSummary[] {
  return [...runs]
    .sort((a, b) => (b.exported_at ?? "").localeCompare(a.exported_at ?? ""))
    .map((h) => {
      const own = rowsOf(rows, h.id);
      const info = (h.log_info as LogInfo | null | undefined) ?? null;
      const secs = own.map((r) => r.seconds).filter((s): s is number => typeof s === "number");
      return {
        id: h.id,
        file: h.file_name ?? "",
        by: h.exported_by ?? "",
        at: h.exported_at ?? "",
        system: h.sap_system ?? "",
        parts: Array.isArray(h.part_ids) ? h.part_ids.length : 0,
        toCheck: own.filter(needsCheck).length,
        seconds: info?.seconds ?? (secs.length ? secs.reduce((a, b) => a + b, 0) : null),
        archived: !!h.archived_at,
        info,
        robot: robotOf(h),
        rows: own,
        ...countOutcomes(own),
      };
    });
}
