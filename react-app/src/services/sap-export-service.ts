/**
 * The text file for the SAP script (M8.2, M9.7, decisions 77, 90 and 92): one file per SAP system with the values MM01
 * needs, already checked. The file is kept, so it can be downloaded again and its results are shown per file.
 */
import type { SapSystem } from "../domain/schema";
import type { Permission } from "../domain/permissions";
import { buildRequestFile, type RequestPart } from "../domain/sap-request";
import { defaultsOf, defaultsRows, exportProblem } from "../domain/sap-export";
import { FIXED_PROFILE } from "../domain/fixed-values";
import type { RecordOf } from "../domain/types";
import { APP_VERSION } from "../config/version";
import { ValidationError, reasonOf } from "../repositories/errors";
import { fromBase64, toBase64 } from "../domain/base64";
import { TRAINING_MARK } from "../domain/training";
import { eachAtOnce } from "./at-once";
import type { DataService } from "./data-service";
import { nameOf } from "./part-name";
import { loadCheckRules } from "./part-rules";
import { loadSapContext, partScreens } from "./sap-service";
import { loadSettings } from "./settings-service";
import { partIssues } from "./workflow-service";

type Part = RecordOf<"parts">;

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** Reference data for the sheets (active entries only). */
export async function sheetReferences(ds: DataService) {
  const [charMap, classes, groups, lines] = await Promise.all([
    ds.repo("charMap").all(),
    ds.repo("classes").all(),
    ds.repo("materialGroups").all(),
    ds.repo("toolLines").all(),
  ]);
  const active = <T extends { active?: boolean | null }>(xs: T[]) => xs.filter((x) => x.active !== false);
  return {
    charMap: charMap
      .map((c) => [c.characteristic, c.part_field] as [string, string])
      .sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1])),
    classes: active(classes).map((c) => [c.class_name, c.keyword ?? ""] as [string, string]),
    materialGroups: active(groups)
      .sort((a, b) => a.code.localeCompare(b.code))
      .map((g) => [g.code, g.meaning ?? ""] as [string, string]),
    useFor: active(lines).map((l) => [l.code, l.meaning ?? ""] as [string, string]),
  };
}

export interface ExportResult {
  parts: Part[];
  fileName: string;
  bytes: Uint8Array;
}

/**
 * The text file for create_in_sap.vbs (M8.2) with the MM01 values of these parts, all of one SAP system. The parts
 * move to Sent to SAP; the file is kept with its results (SAP Monitor).
 */
export async function exportForSap(
  ds: DataService,
  input: {
    system: SapSystem;
    partIds: string[];
    user: string;
    can: (p: Permission) => boolean;
    now: Date;
  },
): Promise<ExportResult> {
  const issues: { field: string; message: string }[] = [];
  if (!input.can("sap.create"))
    issues.push({ field: "parts", message: "You do not have the right to get the text file for SAP" });
  if (!input.partIds.length) issues.push({ field: "parts", message: "Choose at least one part" });
  if (issues.length) throw new ValidationError("handovers", issues);
  await repairRuns(ds, input);

  const [snap, profiles, rules] = await Promise.all([
    loadSettings(ds),
    ds.repo("sapProfiles").all(),
    loadCheckRules(ds),
  ]);
  const allowedRaw = snap.values["export.allowedSystems"]?.value;
  const allowed = Array.isArray(allowedRaw) ? allowedRaw.map(String) : [];
  const parts: Part[] = [];
  for (const p of await eachAtOnce(input.partIds, (id) => ds.repo("parts").get(id))) {
    if (!p) issues.push({ field: "parts", message: "A chosen part was not found - open the list again" });
    else {
      const why = exportProblem(p, input.system, allowed);
      if (why) issues.push({ field: "parts", message: why });
      // checked again: the list in SharePoint can be edited without the app
      const [wrong] = why ? [] : partIssues(p, rules);
      if (wrong)
        issues.push({
          field: "parts",
          message: `"${nameOf(p)}" does not pass the checks any more: ${wrong.message}. Send it back to To fill and correct it`,
        });
      parts.push(p);
    }
  }
  const sorted = [...profiles].sort((a, b) => a.name.localeCompare(b.name));
  const profileIds = new Set(parts.map((p) => p.sap_profile_id ?? sorted[0]?.id ?? ""));
  if (profileIds.size > 1)
    issues.push({
      field: "parts",
      message: "The parts use different SAP profiles - make their text files separately",
    });
  const profile = sorted.find((p) => p.id === [...profileIds][0]) ?? sorted[0];
  if (!profile) issues.push({ field: "parts", message: "No SAP profile - set one up in Settings first" });
  if (issues.length) throw new ValidationError("handovers", issues);

  const fileName = await freeRequestName(ds, input.now, input.system);
  const defaults = defaultsRows(
    (profile!.values ?? {}) as Record<string, { value?: unknown; note?: string | null }>,
    input.system,
  );
  const when = input.now.toISOString().slice(0, 16).replace("T", " ");
  const bytes = new TextEncoder().encode(
    (ds.training ? `${TRAINING_MARK}\r\n` : "") +
      buildRequestFile({
        system: input.system,
        logon: logonEntry(defaultsOf(defaults), input.system),
        created: when,
        by: input.user,
        app: APP_VERSION,
        settings: { ...defaultsOf(defaults), ...FIXED_PROFILE },
        parts: await requestParts(ds, parts, input.now),
      }),
  );
  // the text file is kept last: when the app stops on the way there is no file yet, so no part can get into SAP
  // twice, and repairRuns puts the parts back
  const handover = await ds.repo("handovers").create({
    sap_system: input.system,
    part_ids: parts.map((p) => p.id),
    file_name: fileName,
    exported_by: input.user,
    exported_at: input.now.toISOString(),
  });
  let done: Part[];
  try {
    done = await eachAtOnce(parts, async (p) => {
      const sent = await ds
        .repo("parts")
        .update(
          p.id,
          { status: "in_handover", handover_batch_id: handover.id, reorder_point: p.moq ?? null },
          p.version,
        );
      await ds.log({
        entity: "parts",
        record_id: p.id,
        action: "transition",
        summary: `Ready for SAP -> Sent to SAP (${fileName})`,
      });
      return sent;
    });
    await ds
      .repo("handovers")
      .update(
        handover.id,
        { mime: REQUEST_MIME, size: bytes.length, content: toBase64(bytes) },
        handover.version,
      );
  } catch (e) {
    try {
      await undoRun(ds, handover.id);
    } catch {
      // SharePoint is gone: repairRuns does it later; the first error is the one to show
    }
    throw e;
  }
  return { parts: done, fileName, bytes };
}

/** Parts of a run whose text file was never kept go back to Ready for SAP; the run goes. Can be repeated. */
async function undoRun(ds: DataService, runId: string): Promise<number> {
  const run = await ds.repo("handovers").get(runId);
  if (run?.content) return 0; // finished after all
  const parts = (await ds.repo("parts").all({ status: "in_handover" })).filter(
    (p) => p.handover_batch_id === runId,
  );
  for (const p of parts)
    await ds.repo("parts").update(p.id, { status: "ready_for_sap", handover_batch_id: null }, p.version);
  if (run) await ds.repo("handovers").remove(run.id, run.version);
  return parts.length;
}

/** Longer than making a text file for a full page of parts takes. */
const UNFINISHED_AFTER = 30 * 60_000;

/**
 * Runs left by an app that was closed while it made the text file (M11.4): they have no file, so SAP never got their
 * parts. Called before a new text file is made and when SAP Monitor opens.
 */
export async function repairRuns(
  ds: DataService,
  input: { can: (p: Permission) => boolean; now: Date },
): Promise<number> {
  if (!input.can("sap.create")) return 0;
  let parts = 0;
  for (const h of await ds.repo("handovers").all()) {
    const age = input.now.getTime() - Date.parse(h.exported_at ?? "");
    if (h.size || h.imported_at || h.result_rows || h.robot_state || !(age > UNFINISHED_AFTER)) continue;
    const n = await undoRun(ds, h.id);
    parts += n;
    await ds.log({
      entity: "handovers",
      record_id: h.id,
      action: "transition",
      summary: `The text file ${h.file_name} was never finished: ${n} part(s) back to Ready for SAP`,
    });
  }
  return parts;
}

export const REQUEST_MIME = "text/plain";

/** SAP_request_2026-12-07_0930_C48.txt (local time, as the export file name). */
export function requestFileName(now: Date, system: string): string {
  const p = (n: number) => String(n).padStart(2, "0");
  const d = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
  return `SAP_request_${d}_${p(now.getHours())}${p(now.getMinutes())}_${system}.txt`;
}

/**
 * Two files in the same minute get different names (..._0930-2_C48.txt): the script names its results file after the
 * request file and would take the first file's results as already done.
 */
async function freeRequestName(ds: DataService, now: Date, system: string): Promise<string> {
  const used = new Set((await ds.repo("handovers").all()).map((h) => h.file_name));
  const name = requestFileName(now, system);
  let free = name;
  for (let i = 2; used.has(free); i++) free = name.replace(/_([^_]+)$/, `-${i}_$1`);
  return free;
}

export interface SapFiles {
  files: ExportResult[];
  /** one entry per SAP system whose file could not be made; its parts stay Ready for SAP */
  failed: { system: string; reason: string }[];
  /** the right for the text file is missing: no file at all */
  noRight: boolean;
  /** "Save and start SAP robot": what the robot took (those files are not saved on the PC) */
  robot?: { started: string[]; failed: { file: string; reason: string }[] };
}

/** Excel workflow (M9.7): the request files for these parts, one per SAP system. */
export async function requestFilesFor(
  ds: DataService,
  partIds: readonly string[],
  input: { user: string; can: (p: Permission) => boolean; now: Date },
): Promise<SapFiles> {
  const out: SapFiles = { files: [], failed: [], noRight: false };
  const bySystem = new Map<SapSystem, string[]>();
  for (const p of await eachAtOnce(partIds, (id) => ds.repo("parts").get(id)))
    if (p?.status === "ready_for_sap")
      bySystem.set(p.sap_system, [...(bySystem.get(p.sap_system) ?? []), p.id]);
  if (!bySystem.size) return out;
  if (!input.can("sap.create")) return { ...out, noRight: true };
  for (const [system, ids] of [...bySystem].sort(([a], [b]) => a.localeCompare(b)))
    try {
      out.files.push(await exportForSap(ds, { ...input, system, partIds: ids }));
    } catch (e) {
      const reason = reasonOf(e);
      out.failed.push({ system, reason });
    }
  return out;
}

/** The SAP Logon entry of the system (SAP profile sap_logon_c48 / sap_logon_p50, else the AT&S SSO names). */
export function logonEntry(d: Record<string, string | undefined>, system: string): string {
  const fallback: Record<string, string> = {
    C48: "ERP_CONSOLIDATION_C48_SSO",
    P50: "ERP_PRODUCTION_P50_SSO",
  };
  return (d[`sap_logon_${system.toLowerCase()}`] ?? "").trim() || fallback[system] || system;
}

/** Each part with the values MM01 needs - the same values the copy view shows. */
async function requestParts(ds: DataService, parts: readonly Part[], now: Date): Promise<RequestPart[]> {
  const ctx = await loadSapContext(ds);
  return parts.map((p) => ({
    id: p.id,
    name: nameOf(p),
    info: {
      desc_en: p.desc_en ?? "",
      desc_de: p.desc_de ?? "",
      mfr_part_no: p.mfr_part_no ?? "",
      manufacturer_no: p.manufacturer_no ?? "",
      class_name: p.class_name ?? "",
    },
    screens: partScreens(ctx, p, now),
  }));
}

/** The file a part was sent to SAP in. */
export async function sentFile(ds: DataService, part: { handover_batch_id?: string | null }) {
  const h = part.handover_batch_id ? await ds.repo("handovers").get(part.handover_batch_id) : null;
  if (!h?.content) throw new Error("The file this part was sent in is not kept");
  return { name: h.file_name, mime: h.mime ?? XLSX_MIME, bytes: fromBase64(h.content) };
}
