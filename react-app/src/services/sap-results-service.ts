/**
 * SAP results back (M5.3, decision 65): import the file the Python tool filled, or type the SAP number by hand.
 * Created: the part gets its number, the step results and the message, status Created (locked), and the
 * EN/DE pair goes into the glossary (as Python does). Failed / already in SAP: back to Ready for SAP with the
 * message. Not processed: stays In hand-over. Only parts of this batch that are still In hand-over change.
 */
import type { Permission } from "../domain/permissions";
import { checkMatnr, processedAt, readResults, type ResultPart, type ResultRow } from "../domain/sap-results";
import type { RecordOf } from "../domain/types";
import { ValidationError } from "../repositories/errors";
import type { DataService } from "./data-service";
import { loadExcel, readWorkbook } from "./excel-read";
import { addToMasterList } from "./masterlist-service";
import { learnPair } from "./parts-service";

type Part = RecordOf<"parts">;

export const MAX_RESULT_BYTES = 15 * 1024 * 1024;

export interface ResultPreview {
  problem: string;
  rows: (ResultRow & { current: string })[];
}

async function batchParts(ds: DataService, ids: string[]): Promise<Map<string, Part>> {
  const out = new Map<string, Part>();
  for (const id of ids) {
    const p = await ds.repo("parts").get(id);
    if (p) out.set(id, p);
  }
  return out;
}

/** Read the file and say per row what would happen (nothing is changed). */
export async function previewResults(
  ds: DataService,
  handoverId: string,
  bytes: Uint8Array,
): Promise<ResultPreview> {
  const h = await ds.repo("handovers").get(handoverId);
  if (!h) return { problem: `Hand-over ${handoverId} not found`, rows: [] };
  if (bytes.length > MAX_RESULT_BYTES) return { problem: "The file is larger than 15 MB", rows: [] };
  let wb;
  let subject = "";
  try {
    const x = await loadExcel(bytes);
    wb = await readWorkbook(bytes);
    subject = (x.subject ?? "").trim();
  } catch {
    return { problem: "This file cannot be read as an Excel file (.xlsx)", rows: [] };
  }
  const ids = (h.part_ids ?? []) as string[];
  const parts = await batchParts(ds, ids);
  const res = readResults(wb, { id: h.id, part_ids: ids }, parts as Map<string, ResultPart>, subject);
  if (!res.problem && !res.rows.some((r) => r.outcome !== "extra" && r.outcome !== "changed"))
    res.problem = "No row of this file matches the parts of this hand-over";
  return {
    problem: res.problem,
    rows: res.rows.map((r) => {
      const p = r.part_id ? parts.get(r.part_id) : undefined;
      return { ...r, current: p?.status ?? "" };
    }),
  };
}

export interface ApplyResult {
  created: string[];
  failed: string[];
  unchanged: string[];
  summary: string;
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
  const others = await ds.repo("parts").all({ sap_matnr: v.matnr } as never);
  const clash = others.find((o) => o.id !== part.id);
  if (clash)
    throw new ValidationError("parts", [
      { field: "sap_matnr", message: `SAP number ${v.matnr} is already used by ${clash.id}` },
    ]);
  const from = part.status === "ready_for_sap" ? "Ready for SAP" : "In hand-over";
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
    } as never,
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
    .update(part.id, { status: "ready_for_sap", sap_message: message || null } as never, part.version);
  await ds.log({
    entity: "parts",
    record_id: part.id,
    action: "transition",
    summary: `In hand-over -> Ready for SAP (not created in SAP, ${via}): ${message}`.slice(0, 500),
  });
  return saved;
}

/** Take the results of the file: created / failed parts change, the rest stays. */
export async function applyResults(
  ds: DataService,
  handoverId: string,
  bytes: Uint8Array,
  input: { user: string; can: (p: Permission) => boolean; now: Date; fileName?: string },
): Promise<ApplyResult> {
  if (!input.can("sap.import_results"))
    throw new ValidationError("handovers", [{ field: "file", message: "You cannot import SAP results" }]);
  const pre = await previewResults(ds, handoverId, bytes);
  if (pre.problem) throw new ValidationError("handovers", [{ field: "file", message: pre.problem }]);
  const out: ApplyResult = { created: [], failed: [], unchanged: [], summary: "" };
  const via = `file ${input.fileName ?? ""}`.trim();
  for (const r of pre.rows) {
    if (!r.part_id) continue;
    const p = await ds.repo("parts").get(r.part_id);
    if (!p || p.status !== "in_handover" || p.handover_batch_id !== handoverId) {
      if (r.outcome !== "extra") out.unchanged.push(r.part_id);
      continue;
    }
    if (r.outcome === "created") {
      await setCreated(ds, p, {
        matnr: r.matnr,
        steps: r.steps,
        message: r.message,
        at: processedAt(r.time) || input.now.toISOString(),
        user: input.user,
        via,
      });
      out.created.push(p.id);
    } else if (r.outcome === "failed" || r.outcome === "duplicate") {
      await setFailed(ds, p, r.message || r.note, via);
      out.failed.push(p.id);
    } else out.unchanged.push(p.id);
  }
  const h = (await ds.repo("handovers").get(handoverId))!;
  out.summary = await batchSummary(ds, h);
  await ds
    .repo("handovers")
    .update(h.id, { imported_at: input.now.toISOString(), result_summary: out.summary } as never, h.version);
  return out;
}

/** "2 created, 1 back to Ready for SAP, 0 waiting" from the parts as they are now. */
export async function batchSummary(ds: DataService, h: RecordOf<"handovers">): Promise<string> {
  const parts = [...(await batchParts(ds, (h.part_ids ?? []) as string[])).values()];
  const mine = parts.filter((p) => p.handover_batch_id === h.id);
  const created = mine.filter((p) => p.status === "created").length;
  const waiting = mine.filter((p) => p.status === "in_handover").length;
  const back = mine.length - created - waiting;
  const bits = [`${created} created`];
  if (back) bits.push(`${back} not created`);
  bits.push(waiting ? `${waiting} waiting` : "complete");
  return bits.join(", ");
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
  if (!p) issues.push({ field: "sap_matnr", message: `Part ${partId} not found` });
  else if (p.status !== "in_handover" && p.status !== "ready_for_sap")
    issues.push({
      field: "sap_matnr",
      message: `${p.id} is not Ready for SAP or In hand-over (${p.status})`,
    });
  if (issues.length) throw new ValidationError("parts", issues);
  const saved = await setCreated(ds, p!, {
    matnr: matnr.trim(),
    message: input.message,
    at: input.now.toISOString(),
    user: input.user,
    via: "entered by hand",
  });
  if (saved.handover_batch_id) await refreshBatch(ds, saved.handover_batch_id);
  return saved;
}

/** Not created in SAP (by hand): back to Ready for SAP with the reason. */
export async function markNotCreated(
  ds: DataService,
  partId: string,
  reason: string,
  input: { can: (p: Permission) => boolean },
): Promise<Part> {
  const issues: { field: string; message: string }[] = [];
  if (!input.can("sap.enter_number"))
    issues.push({ field: "sap_message", message: "You cannot enter SAP results" });
  if (!reason.trim()) issues.push({ field: "sap_message", message: "Write why it was not created" });
  const p = await ds.repo("parts").get(partId);
  if (!p || p.status !== "in_handover")
    issues.push({ field: "sap_message", message: `${partId} is not In hand-over` });
  if (issues.length) throw new ValidationError("parts", issues);
  const saved = await setFailed(ds, p!, reason.trim(), "entered by hand");
  if (saved.handover_batch_id) await refreshBatch(ds, saved.handover_batch_id);
  return saved;
}

async function refreshBatch(ds: DataService, id: string) {
  const h = await ds.repo("handovers").get(id);
  if (h)
    await ds
      .repo("handovers")
      .update(h.id, { result_summary: await batchSummary(ds, h) } as never, h.version);
}
