/**
 * SAP results back (M8.2, decision 77): drop the results file of create_in_sap.vbs, or type the SAP number by hand.
 * Created: the part gets its number, the step results and the message, status Created (locked), the EN/DE pair
 * goes into the glossary and the master list gets its row. Failed / already in SAP: back to Ready for SAP with the
 * message. Not processed: stays waiting. Only parts still waiting change.
 */
import type { Permission } from "../domain/permissions";
import {
  checkMatnr,
  processedAt,
  readResults,
  resultSummary,
  runKey,
  wrongRun,
  type ResultRow,
} from "../domain/sap-results";
import { explain, isLogText, logInfo, parseSapLog, type LogPart } from "../domain/sap-log";
import { MAX_MESSAGE, type StoredResult } from "../domain/sap-monitor";
import { isResultsText, readResultLines, splitResults } from "../domain/sap-request";
import type { RecordOf } from "../domain/types";
import { ValidationError } from "../repositories/errors";
import type { DataService } from "./data-service";
import { addToMasterList } from "./masterlist-service";
import { nameOf } from "./part-name";
import { learnPair } from "./parts-service";

type Part = RecordOf<"parts">;

export const MAX_RESULT_BYTES = 15 * 1024 * 1024;

export interface ResultPreview {
  problem: string;
  /** current: the part's status now; name: how the part is shown (its description) */
  rows: (ResultRow & { current: string; name: string })[];
}

/** The parts a results file can belong to: sent to SAP, plus created ones (a file read twice says "already done"). */
async function resultParts(ds: DataService): Promise<Part[]> {
  const [waiting, created] = await Promise.all([
    ds.repo("parts").all({ status: "in_handover" }),
    ds.repo("parts").all({ status: "created" }),
  ]);
  return [...waiting, ...created];
}

/** Rows of another run than the one the part is in now are not taken; their note says why. */
async function onlyOwnRun(
  ds: DataService,
  rows: readonly ResultRow[],
  parts: ReadonlyMap<string, Part>,
  text: string,
  fileName: string,
): Promise<ResultRow[]> {
  const runs = await ds.repo("handovers").all();
  const byId = new Map(runs.map((h) => [h.id, h]));
  const known = new Set(runs.map((h) => runKey(h.file_name)).filter(Boolean));
  // the log inside the file names the text file the script ran with; a file name can be changed
  const names = [runKey(parseSapLog(splitResults(text).log).file), runKey(fileName)].filter(Boolean);
  const file = names.find((k) => known.has(k)) ?? names[0] ?? "";
  return rows.map((r) => {
    const p = r.part_id ? parts.get(r.part_id) : undefined;
    if (!p) return r;
    const own = p.handover_batch_id ? byId.get(p.handover_batch_id) : undefined;
    const note = wrongRun(r, {
      file,
      known: known.has(file),
      own: runKey(own?.file_name),
      sentAt: own?.exported_at ?? "",
      system: p.sap_system,
      waiting: p.status === "in_handover",
    });
    return note ? { ...r, part_id: null, outcome: "extra" as const, note } : r;
  });
}

/** Read the file and say per row what would happen (nothing is changed). */
export async function previewResults(
  ds: DataService,
  bytes: Uint8Array,
  fileName = "",
): Promise<ResultPreview> {
  if (bytes.length > MAX_RESULT_BYTES) return { problem: "The file is larger than 15 MB", rows: [] };
  const text = new TextDecoder().decode(bytes);
  if (!isResultsText(text))
    return {
      problem: "This file cannot be read - drop the results file of the SAP script (SAP_results_....txt)",
      rows: [],
    };
  const table = readResultLines(text);
  if (table.problem) return { problem: table.problem, rows: [] };
  const parts = await resultParts(ds);
  const res = readResults(table.lines, parts);
  if (!res.problem && !res.rows.some((r) => r.part_id))
    res.problem = "No row of this file matches a part sent to SAP";
  const byId = new Map(parts.map((p) => [p.id, p]));
  const rows = await onlyOwnRun(ds, res.rows, byId, text, fileName);
  return {
    problem: res.problem,
    rows: rows.map((r, i) => {
      const p = byId.get(res.rows[i]!.part_id ?? "");
      return { ...r, current: p?.status ?? "", name: p ? nameOf(p) : r.desc_en };
    }),
  };
}

export interface ApplyResult {
  created: string[];
  failed: string[];
  unchanged: string[];
  /** rows of the file that could not be taken, with the reason */
  notTaken: { name: string; note: string }[];
  /** the text files (handovers) these parts were sent in */
  runs: string[];
}

const STEP = (s: string) => (s.toUpperCase() === "OK" ? "ok" : s ? "failed" : null);

async function setCreated(
  ds: DataService,
  part: Part,
  v: {
    matnr: string;
    steps?: { main: string; new: string; unv: string };
    message?: string;
    at: string;
    user: string;
    via: string;
  },
): Promise<Part> {
  const others = await ds.repo("parts").all({ sap_matnr: v.matnr });
  // C48 and P50 count on their own: a test part never blocks a real one
  const clash = others.find((o) => o.id !== part.id && o.sap_system === part.sap_system);
  if (clash)
    throw new ValidationError("parts", [
      { field: "sap_matnr", message: `SAP number ${v.matnr} is already used by "${nameOf(clash)}"` },
    ]);
  const from = part.status === "ready_for_sap" ? "Ready for SAP" : "Sent to SAP";
  const saved = await ds.repo("parts").update(
    part.id,
    {
      status: "created",
      sap_matnr: v.matnr,
      sap_main: v.steps ? (STEP(v.steps.main) ?? "ok") : "ok",
      sap_new: v.steps ? STEP(v.steps.new) : "ok",
      sap_unv: v.steps ? STEP(v.steps.unv) : "ok",
      sap_message: v.message || null,
      sap_created_by: v.user,
      sap_created_at: v.at,
    },
    part.version,
  );
  await learnPair(ds, saved.desc_en ?? "", saved.desc_de ?? "", v.matnr);
  const note = await addToMasterList(ds, saved, { user: v.user, now: new Date(v.at) });
  await ds.log({
    entity: "parts",
    record_id: part.id,
    action: "transition",
    summary: `${from} -> Created (SAP ${v.matnr}, ${v.via}); ${note}`,
  });
  return saved;
}

async function setFailed(ds: DataService, part: Part, message: string, via: string): Promise<Part> {
  const saved = await ds
    .repo("parts")
    .update(part.id, { status: "ready_for_sap", sap_message: message || null }, part.version);
  await ds.log({
    entity: "parts",
    record_id: part.id,
    action: "transition",
    summary: `Sent to SAP -> Ready for SAP (not created in SAP, ${via}): ${message}`.slice(0, 500),
  });
  return saved;
}

/**
 * Keep what SAP said about these parts with the file they were sent in (SAP Monitor). A part that is there already
 * is replaced, so the same run read twice or finished later does not count double.
 */
async function keepResults(
  ds: DataService,
  found: { part: Part; result: Omit<StoredResult, "part_id" | "name"> }[],
  now: Date,
): Promise<void> {
  const byRun = new Map<string, StoredResult[]>();
  for (const { part, result } of found) {
    const run = part.handover_batch_id;
    if (!run) continue;
    const row: StoredResult = {
      part_id: part.id,
      name: nameOf(part),
      ...result,
      message: result.message.slice(0, MAX_MESSAGE),
      findings: result.outcome === "created" ? explain(result.message) : [],
    };
    byRun.set(run, [...(byRun.get(run) ?? []), row]);
  }
  for (const [run, rows] of byRun) {
    const h = await ds.repo("handovers").get(run);
    if (!h) continue;
    const ids = new Set(rows.map((r) => r.part_id));
    const before = Array.isArray(h.result_rows) ? (h.result_rows as StoredResult[]) : [];
    // the results file once more without its log: what the log said about the PO text stays
    for (const r of rows) {
      const old = before.find((b) => b.part_id === r.part_id && b.matnr === r.matnr);
      const po = old?.findings?.find((f) => f.k === "poGerman" || f.k === "poOther");
      if (po && r.findings) r.findings = [po, ...r.findings];
    }
    const all = [...before.filter((r) => !ids.has(r.part_id)), ...rows];
    await ds.repo("handovers").update(
      h.id,
      {
        result_rows: all,
        result_summary: resultSummary(all),
        imported_at: now.toISOString(),
        // something new happened to an archived run: show it again
        archived_at: null,
        archived_by: null,
      },
      h.version,
    );
  }
}

const BY_HAND = { partial: false, main: "", new: "", unv: "", seconds: null, by_hand: true };

/** Take the results of the file: created / failed parts change, the rest stays. */
export async function applyResults(
  ds: DataService,
  bytes: Uint8Array,
  input: { user: string; can: (p: Permission) => boolean; now: Date; fileName?: string },
): Promise<ApplyResult> {
  if (!input.can("sap.import_results"))
    throw new ValidationError("parts", [{ field: "file", message: "You cannot import SAP results" }]);
  const pre = await previewResults(ds, bytes, input.fileName);
  if (pre.problem) throw new ValidationError("parts", [{ field: "file", message: pre.problem }]);
  const out: ApplyResult = { created: [], failed: [], unchanged: [], notTaken: [], runs: [] };
  const via = `file ${input.fileName ?? ""}`.trim();
  const found: Parameters<typeof keepResults>[1] = [];
  try {
    for (const r of pre.rows) {
      if (r.outcome === "changed" || r.outcome === "extra")
        out.notTaken.push({ name: r.name || r.mfr_part_no, note: r.note });
      if (!r.part_id) continue;
      const p = await ds.repo("parts").get(r.part_id);
      if (p?.handover_batch_id && !out.runs.includes(p.handover_batch_id)) out.runs.push(p.handover_batch_id);
      const at = processedAt(r.time) || input.now.toISOString();
      // the file again: the part stays as it is, the kept result gets all that the file says
      const again = p?.status === "created" && r.outcome === "created" && p.sap_matnr === r.matnr;
      const outcome = r.outcome;
      if (
        !p ||
        (p.status !== "in_handover" && !again) ||
        (outcome !== "created" && outcome !== "failed" && outcome !== "duplicate")
      ) {
        // two numbers for one part: there may be a second material in SAP
        if (p?.status === "created" && r.outcome === "created")
          out.notTaken.push({
            name: nameOf(p),
            note: `The file says SAP number ${r.matnr}, but this part already has ${p.sap_matnr}: check both in SAP`,
          });
        out.unchanged.push(r.part_id);
        continue;
      }
      if (again) {
        out.unchanged.push(p.id);
        // what could not be written the first time; what is there stays as it is
        await learnPair(ds, p.desc_en ?? "", p.desc_de ?? "", r.matnr);
        await addToMasterList(ds, p, { user: input.user, now: new Date(at) });
      } else if (outcome === "created") {
        try {
          await setCreated(ds, p, {
            matnr: r.matnr,
            steps: r.steps,
            message: r.message,
            at,
            user: input.user,
            via,
          });
        } catch (e) {
          // this row is refused; the other parts of the file are still taken
          if (!(e instanceof ValidationError)) throw e;
          out.notTaken.push({ name: nameOf(p), note: e.issues.map((i) => i.message).join(" ") });
          continue;
        }
        out.created.push(p.id);
      } else {
        await setFailed(ds, p, r.message || r.note, via);
        out.failed.push(p.id);
      }
      found.push({
        part: p,
        result: {
          outcome,
          matnr: r.matnr,
          partial: r.status === "PARTIAL",
          ...r.steps,
          message: r.message || (outcome === "created" ? "" : r.note),
          time: at,
          seconds: r.seconds,
        },
      });
    }
  } finally {
    // also when one part stops the import: the parts before it are changed, so their results are kept
    await keepResults(ds, found, input.now);
  }
  return out;
}

export interface DroppedFile {
  name: string;
  bytes: Uint8Array;
}

export interface TakenFiles extends ApplyResult {
  /** runs that got something from a log */
  logs: string[];
  /** files that cannot be used, with the reason */
  problems: { name: string; problem: string }[];
}

/** The script writes the results as UTF-8 and SAP_log_....txt as UTF-16. */
function decode(bytes: Uint8Array): string {
  const utf16 = bytes[0] === 0xff && bytes[1] === 0xfe;
  return new TextDecoder(utf16 ? "utf-16le" : "utf-8").decode(bytes);
}

const key = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim().toUpperCase();
/** "SAP_request_2026-12-15_1147_C48 (1).txt" (downloaded twice) is the same file */
const fileKey = (s: string | null | undefined) => key(s).replace(/ \(\d+\)(?=\.TXT$)/, "");

/** Keep what the log says with its run: duplicate search, seconds, where it stopped, a wrong PO text. */
async function applyLog(ds: DataService, text: string, runs: readonly string[]): Promise<string | null> {
  const log = parseSapLog(text);
  const all = await ds.repo("handovers").all();
  const named = all.filter((h) => fileKey(h.file_name) === fileKey(log.file));
  const run =
    named.find((h) => runs.includes(h.id)) ??
    (named.length === 1 ? named[0] : undefined) ??
    (runs.length === 1 ? all.find((h) => h.id === runs[0]) : undefined);
  if (!run) return null;
  const ids = new Set(Array.isArray(run.part_ids) ? run.part_ids.map(String) : []);
  const parts = (await ds.repo("parts").all()).filter((p) => ids.has(p.id));
  const idOf = (l: LogPart): string | undefined => {
    const byNo = l.matnr && parts.find((p) => p.sap_matnr === l.matnr);
    if (byNo) return byNo.id;
    const same = parts.filter((p) => key(p.mfr_part_no) === key(l.part_no));
    if (same.length === 1) return same[0]!.id;
    const named = (same.length ? same : parts).filter((p) =>
      [nameOf(p), p.desc_en].some((n) => key(n) === key(l.name)),
    );
    return named.length === 1 ? named[0]!.id : undefined;
  };
  const info = logInfo(log, idOf);
  if (!Object.keys(info.parts).length && !info.stopped) return null;
  const po = new Map(log.parts.map((l) => [idOf(l), l.po]));
  const rows = (Array.isArray(run.result_rows) ? (run.result_rows as StoredResult[]) : []).map((r) => {
    const found = po.get(r.part_id);
    if (!found || r.outcome !== "created") return r;
    const rest = (r.findings ?? explain(r.message)).filter((f) => f.k !== "poGerman" && f.k !== "poOther");
    return { ...r, findings: [found, ...rest] };
  });
  await ds
    .repo("handovers")
    .update(run.id, { log_info: info, ...(rows.length ? { result_rows: rows } : {}) }, run.version);
  return run.id;
}

/**
 * Files dropped on SAP Monitor: the results file (with the log in it), or, from a script before 2026-12-15, the
 * results file and SAP_log_....txt together. Saved at once (the user's decision of 2026-12-15).
 */
export async function takeSapFiles(
  ds: DataService,
  files: readonly DroppedFile[],
  input: { user: string; can: (p: Permission) => boolean; now: Date },
): Promise<TakenFiles> {
  const out: TakenFiles = {
    created: [],
    failed: [],
    unchanged: [],
    notTaken: [],
    runs: [],
    logs: [],
    problems: [],
  };
  const logs: { name: string; text: string }[] = [];
  for (const f of files) {
    const text = f.bytes.length > MAX_RESULT_BYTES ? "" : decode(f.bytes);
    if (isLogText(text)) {
      logs.push({ name: f.name, text });
      continue;
    }
    try {
      const r = await applyResults(ds, f.bytes, { ...input, fileName: f.name });
      out.created.push(...r.created);
      out.failed.push(...r.failed);
      out.unchanged.push(...r.unchanged);
      out.notTaken.push(...r.notTaken);
      out.runs.push(...r.runs.filter((id) => !out.runs.includes(id)));
      const inside = isResultsText(text) ? splitResults(text).log : "";
      if (inside) logs.unshift({ name: "", text: inside });
    } catch (e) {
      if (!(e instanceof ValidationError)) throw e;
      out.problems.push({ name: f.name, problem: e.issues.map((i) => i.message).join(" ") });
    }
  }
  if (logs.length && !input.can("sap.import_results")) return out;
  for (const l of logs) {
    const run = await applyLog(ds, l.text, out.runs);
    if (run) {
      out.logs.push(run);
      if (!out.runs.includes(run)) out.runs.push(run);
    } else if (l.name)
      out.problems.push({ name: l.name, problem: "This log belongs to no text file that this app made" });
  }
  return out;
}

/** The SAP number typed by hand (MM01 done by hand from the copy view, or a row the import could not take). */
export async function enterSapNumber(
  ds: DataService,
  partId: string,
  matnr: string,
  input: { user: string; can: (p: Permission) => boolean; now: Date; message?: string },
): Promise<Part> {
  const issues: { field: string; message: string }[] = [];
  if (!input.can("sap.enter_number"))
    issues.push({ field: "sap_matnr", message: "You cannot enter SAP numbers" });
  const bad = checkMatnr(matnr);
  if (bad) issues.push({ field: "sap_matnr", message: bad });
  const p = await ds.repo("parts").get(partId);
  if (!p) issues.push({ field: "sap_matnr", message: "This part was not found" });
  else if (p.status !== "in_handover" && p.status !== "ready_for_sap")
    issues.push({
      field: "sap_matnr",
      message: `"${nameOf(p)}" is not waiting for SAP (${p.status})`,
    });
  if (issues.length) throw new ValidationError("parts", issues);
  const at = input.now.toISOString();
  const saved = await setCreated(ds, p!, {
    matnr: matnr.trim(),
    message: input.message,
    at,
    user: input.user,
    via: "entered by hand",
  });
  const result = { ...BY_HAND, outcome: "created" as const, matnr: matnr.trim(), time: at };
  await keepResults(ds, [{ part: saved, result: { ...result, message: input.message ?? "" } }], input.now);
  return saved;
}

/** Not created in SAP (by hand): back to Ready for SAP with the reason. */
export async function markNotCreated(
  ds: DataService,
  partId: string,
  reason: string,
  input: { can: (p: Permission) => boolean; now?: Date },
): Promise<Part> {
  const issues: { field: string; message: string }[] = [];
  if (!input.can("sap.enter_number"))
    issues.push({ field: "sap_message", message: "You cannot enter SAP results" });
  if (!reason.trim()) issues.push({ field: "sap_message", message: "Write why it was not created" });
  const p = await ds.repo("parts").get(partId);
  if (!p || p.status !== "in_handover")
    issues.push({ field: "sap_message", message: "This part is not waiting for an SAP number" });
  if (issues.length) throw new ValidationError("parts", issues);
  const saved = await setFailed(ds, p!, reason.trim(), "entered by hand");
  const now = input.now ?? new Date();
  const result = { ...BY_HAND, outcome: "failed" as const, matnr: "", time: now.toISOString() };
  await keepResults(ds, [{ part: saved, result: { ...result, message: reason.trim() } }], now);
  return saved;
}
