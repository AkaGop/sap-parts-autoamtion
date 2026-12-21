/**
 * SAP results back (M8.2, decision 77): what create_in_sap.vbs wrote into its results file, row by row. A row
 * belongs to the part with its "App ID"; description and part number are only shown.
 */
import { APP_ID_HEADER } from "./sap-request";

export type ResultOutcome = "created" | "failed" | "duplicate" | "open" | "changed" | "extra";

export interface ResultRow {
  row: number;
  part_id: string | null;
  outcome: ResultOutcome;
  matnr: string;
  /** status as the script writes it (OK, PARTIAL, ERROR, DUPLICATE or empty) */
  status: string;
  steps: { main: string; new: string; unv: string };
  message: string;
  time: string;
  /** seconds the script needed for the part; null when the file has no such column (older script) */
  seconds: number | null;
  /** why the row is not taken / what to check */
  note: string;
  desc_en: string;
  mfr_part_no: string;
}

export interface ResultPart {
  id: string;
  status: string;
}

const H = {
  id: APP_ID_HEADER,
  desc_en: "Description EN (max 40)",
  mfr: "Mfr Part Number",
  matnr: "SAP Material No",
  main: "Main record",
  new: "Val. type NEW",
  unv: "Val. type UNV",
  status: "Status",
  message: "Message",
  time: "Processed at",
} as const;

/** SAP material numbers are digits (the HTB3 numbers have 7). */
export function checkMatnr(v: string): string {
  const s = v.trim();
  if (!s) return "Enter the SAP material number";
  if (!/^\d{5,18}$/.test(s)) return `"${s}" is not an SAP material number (5-18 digits)`;
  return "";
}

const SECONDS_HEADER = "Seconds";

/** "41.5" (or "41,5") -> 41.5; anything else -> null */
function secondsOf(s: string): number | null {
  const n = Number(s.replace(",", "."));
  return s && Number.isFinite(n) && n >= 0 ? n : null;
}

/** "2026-12-03 09:15" (local time of the SAP PC, as the script writes it) -> ISO; "" when not a date and time. */
export function processedAt(s: string): string {
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/.exec(s.trim());
  if (!m) return "";
  const d = new Date(`${m[1]}T${m[2]}:00`);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString();
}

export interface ReadResults {
  /** the file cannot be used at all ("" = it can) */
  problem: string;
  rows: ResultRow[];
}

/**
 * `lines`: the header line and one line per part (sap-request.ts readResultLines). `parts`: the parts sent to SAP
 * and the created ones (so a file read twice says "already done").
 */
export function readResults(lines: readonly string[][], parts: readonly ResultPart[]): ReadResults {
  const header = (lines[0] ?? []).map((h) => h.trim());
  const missing = Object.values(H).filter((h) => !header.includes(h));
  if (missing.length)
    return {
      problem: `This results file is not complete (columns missing: ${missing.join(", ")})`,
      rows: [],
    };
  const secCol = header.indexOf(SECONDS_HEADER);
  const byId = new Map(parts.map((p) => [p.id, p]));
  const rows: ResultRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const r = lines[i]!;
    const v = (k: keyof typeof H) => (r[header.indexOf(H[k])] ?? "").trim();
    const status = v("status").toUpperCase();
    const matnr = v("matnr");
    const part = byId.get(v("id"));
    const base = {
      row: i + 1,
      part_id: part?.id ?? null,
      matnr,
      status,
      steps: { main: v("main"), new: v("new"), unv: v("unv") },
      message: v("message"),
      time: v("time"),
      seconds: secCol >= 0 ? secondsOf((r[secCol] ?? "").trim()) : null,
      desc_en: v("desc_en"),
      mfr_part_no: v("mfr"),
    };
    if (!part) {
      rows.push({
        ...base,
        outcome: "extra",
        note: "This part is not waiting for SAP any more (or was not found)",
      });
      continue;
    }
    let outcome: ResultOutcome;
    let note = "";
    if (matnr && checkMatnr(matnr)) {
      outcome = "changed";
      note = checkMatnr(matnr);
    } else if (matnr && (status === "OK" || status === "PARTIAL" || status === "")) {
      outcome = "created";
      if (status === "PARTIAL") note = "Created with a problem - see the message";
      else if (!status) note = "SAP number without a status - taken as created";
    } else if (status === "DUPLICATE") {
      outcome = "duplicate";
      note = "Already in SAP - not created";
    } else if (status === "ERROR" || status === "PARTIAL") {
      outcome = "failed";
    } else {
      outcome = "open";
      note = "Not processed yet";
    }
    rows.push({ ...base, outcome, note });
  }
  return { problem: "", rows };
}

export function resultSummary(rows: readonly { outcome: ResultOutcome }[]): string {
  const n = (o: ResultOutcome) => rows.filter((r) => r.outcome === o).length;
  const bits = [`${n("created")} created`];
  if (n("failed")) bits.push(`${n("failed")} failed`);
  if (n("duplicate")) bits.push(`${n("duplicate")} already in SAP`);
  if (n("open")) bits.push(`${n("open")} open`);
  if (n("changed")) bits.push(`${n("changed")} changed (not taken)`);
  return bits.join(", ");
}
