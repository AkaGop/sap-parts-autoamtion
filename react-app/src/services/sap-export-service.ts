/**
 * Export for SAP (M5.2, decisions 64 and 76): one file per SAP system. The parts go into a copy of the real
 * SP_input_template.xlsx (formatting, help sheet, formulas kept), with Defaults from the SAP profile, CharMap,
 * Classes, Material groups and Use for list from the reference data. The parts move to Sent to SAP
 * (status in_handover). The file is kept (an internal record users never see by number) so each part can offer
 * "download the file it was sent in". The Python Spare_Part_Creator opens the file unchanged.
 */
import ExcelJS from "exceljs";
import type { Permission } from "../domain/permissions";
import { buildRequestFile, type RequestPart } from "../domain/sap-request";
import {
  defaultsOf,
  defaultsRows,
  exportFileName,
  exportProblem,
  exportRow,
  type DefaultsRow,
  type ExportCell,
} from "../domain/sap-export";
import type { RecordOf } from "../domain/types";
import { ValidationError } from "../repositories/errors";
import { fromBase64 } from "./attachment-service";
import type { DataService } from "./data-service";
import { nameOf } from "./part-name";
import { loadSapContext, partScreens } from "./sap-service";
import { loadSettings } from "./settings-service";

type Part = RecordOf<"parts">;

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const TEMPLATE_URL = "templates/SP_input_template.xlsx";
/** The Parts sheet keeps at least this many formatted rows (as the template). */
const TEMPLATE_ROWS = 499;

export interface SheetData {
  system: string;
  /** shown as the workbook title, e.g. "2026-12-04 09:30" */
  when: string;
  parts: Record<string, ExportCell>[];
  defaults: DefaultsRow[];
  charMap: [string, string][];
  classes: [string, string][];
  materialGroups: [string, string][];
  useFor: [string, string][];
}

/** The browser loads the template shipped with the app. */
export async function fetchTemplate(): Promise<Uint8Array> {
  const res = await fetch(TEMPLATE_URL);
  if (!res.ok) throw new Error(`The SAP template could not be loaded (${res.status})`);
  return new Uint8Array(await res.arrayBuffer());
}

const col = (n: number) => {
  let s = "";
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
};

/** Write header + rows into a sheet; old rows below are emptied (formatting stays). */
function fillSheet(ws: ExcelJS.Worksheet, header: string[] | null, rows: ExportCell[][], from = 1) {
  const old = ws.rowCount;
  let r = from;
  if (header) ws.getRow(r++).values = header;
  for (const row of rows) {
    const xr = ws.getRow(r++);
    row.forEach((v, i) => (xr.getCell(i + 1).value = v));
  }
  const width = Math.max(header?.length ?? 0, ...rows.map((x) => x.length), ws.columnCount);
  for (; r <= old; r++) {
    const xr = ws.getRow(r);
    for (let c = 1; c <= width; c++) xr.getCell(c).value = null;
  }
}

/** The filled workbook (bytes). Pure apart from exceljs; used by the export and the compat test. */
export async function buildSapWorkbook(template: Uint8Array, d: SheetData): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(template as unknown as ArrayBuffer);
  const ws = wb.getWorksheet("Parts");
  if (!ws) throw new Error("The SAP template has no Parts sheet");
  const header = (ws.getRow(1).values as ExcelJS.CellValue[]).slice(1).map((v) => String(v ?? "").trim());
  const at = (h: string) => header.indexOf(h) + 1;
  const classCol = at("Class (ECL_B_..)");
  const meaningCol = at("Class meaning (auto)");
  const last = Math.max(TEMPLATE_ROWS, d.parts.length + 1);
  for (let r = 2; r <= last; r++) {
    const row = ws.getRow(r);
    for (let c = 1; c <= header.length; c++) {
      const h = header[c - 1]!;
      const v = r - 2 < d.parts.length ? (d.parts[r - 2]![h] ?? null) : null;
      row.getCell(c).value = v;
    }
    if (meaningCol && classCol) {
      const f = `${col(classCol)}${r}`;
      row.getCell(meaningCol).value = {
        formula: `IF(${f}="","",IFERROR(VLOOKUP(MID(UPPER(${f}),SEARCH("ECL_B_",UPPER(${f})),14),Classes!$B:$C,2,FALSE),"!! NOT IN CLASS LIST"))`,
      } as ExcelJS.CellFormulaValue;
    }
  }
  // Dropdowns: exceljs drops Excel's cross-sheet (x14) lists, so all rules are written again.
  const rules: [string, ExcelJS.DataValidation][] = [];
  const yn: ExcelJS.DataValidation = { type: "list", allowBlank: true, formulae: ['"Y,N"'] };
  for (const h of [
    "Create (Y/N)",
    "Military good (Y/N)",
    "Consignment stock (Y/N)",
    "Create even if found in SAP (Y)",
  ])
    if (at(h)) rules.push([`${col(at(h))}2:${col(at(h))}${last}`, yn]);
  const cat = at("Part category (New part / Consumable)");
  if (cat)
    rules.push([
      `${col(cat)}2:${col(cat)}${last}`,
      { type: "list", allowBlank: true, formulae: ['"New part,Consumable"'] },
    ]);
  for (const h of ["Description EN (max 40)", "Description DE (max 40)"])
    if (at(h))
      rules.push([
        `${col(at(h))}2:${col(at(h))}${last}`,
        {
          type: "textLength",
          operator: "lessThanOrEqual",
          allowBlank: true,
          formulae: [40],
          showErrorMessage: true,
          errorTitle: "Too long",
          error: "SAP allows at most 40 characters",
        },
      ]);
  const mg = at("Material group (36..)");
  if (mg && d.materialGroups.length)
    rules.push([
      `${col(mg)}2:${col(mg)}1000`,
      {
        type: "list",
        allowBlank: true,
        formulae: [`'Material groups'!$A$2:$A$${d.materialGroups.length + 1}`],
        showInputMessage: true,
        promptTitle: "Material group",
        prompt: d.materialGroups.map(([c, m]) => `${c} ${m}`).join("\n"),
      },
    ]);
  const uf = header.findIndex((h) => h.startsWith("Use for (lines)")) + 1;
  if (uf && d.useFor.length)
    rules.push([
      `${col(uf)}2:${col(uf)}1000`,
      {
        type: "list",
        allowBlank: true,
        formulae: [`'Use for list'!$A$2:$A$${d.useFor.length + 1}`],
        showErrorMessage: false,
        showInputMessage: true,
        promptTitle: "Use for",
        prompt: "Pick a line or type several: DSM; ECP; FET  -  or one name  -  or N/A if nothing fits.",
      },
    ]);
  const dv = (ws as unknown as { dataValidations: { model: Record<string, ExcelJS.DataValidation> } })
    .dataValidations;
  dv.model = Object.fromEntries(rules);

  const sheet = (name: string) => wb.getWorksheet(name) ?? wb.addWorksheet(name);
  fillSheet(
    sheet("Defaults"),
    ["Setting", "Value", "Where / note (from manual V4)"],
    d.defaults.map((r) => [r.setting, r.value, r.note || null]),
  );
  fillSheet(
    sheet("CharMap"),
    ["Characteristic description (as shown in classification)", "Filled from Parts column"],
    d.charMap,
  );
  fillSheet(
    sheet("Classes"),
    ["Pick list", "Class", "Keyword"],
    [...d.classes]
      .sort((a, b) => a[1].toUpperCase().localeCompare(b[1].toUpperCase()))
      .map(([code, kw]) => [`${kw}  |  ${code}`, code, kw]),
  );
  fillSheet(
    sheet("Material groups"),
    ["Pick list", "Material group", "Meaning"],
    d.materialGroups.map(([c, m]) => [`${c} - ${m}`, c, m]),
  );
  fillSheet(
    sheet("Use for list"),
    ["Use for (line or name)", "Meaning"],
    [...d.useFor].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)),
  );
  wb.title = `SAP export ${d.system} ${d.when}`;
  wb.keywords = `${d.system} ${d.parts.length}`;
  wb.creator = "SAP Parts Automation";
  return new Uint8Array((await wb.xlsx.writeBuffer()) as ArrayBuffer);
}

function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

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

/** Parts that may be exported for this system, and why the others may not. */
export async function exportCandidates(ds: DataService, system: string) {
  const [parts, snap] = await Promise.all([
    ds.repo("parts").all({ status: "ready_for_sap" } as never),
    loadSettings(ds),
  ]);
  const allowedRaw = snap.values["export.allowedSystems"]?.value;
  const allowed = Array.isArray(allowedRaw) ? allowedRaw.map(String) : [];
  return {
    parts: parts.filter((p) => p.sap_system === system),
    blocked:
      allowed.length && !allowed.includes(system)
        ? exportProblem({ id: "", status: "ready_for_sap", sap_system: system }, system, allowed)
        : "",
    pattern: String(snap.values["export.fileName"]?.value ?? ""),
  };
}

/**
 * "excel": the SP_input file (fallback, Python tool or by hand). "script": Create in SAP (M8.2) - the request file
 * for create_in_sap.vbs with the MM01 values already worked out. Same checks, same record, same status for both.
 */
export type SendFormat = "excel" | "script";

export async function exportForSap(
  ds: DataService,
  input: {
    system: string;
    partIds: string[];
    user: string;
    can: (p: Permission) => boolean;
    now: Date;
    template: () => Promise<Uint8Array>;
    format?: SendFormat;
  },
): Promise<ExportResult> {
  const format = input.format ?? "excel";
  const issues: { field: string; message: string }[] = [];
  if (format === "excel" && !input.can("sap.export"))
    issues.push({ field: "parts", message: "You cannot export parts for SAP" });
  if (format === "script" && !input.can("sap.create"))
    issues.push({ field: "parts", message: "You cannot create parts in SAP" });
  if (!input.partIds.length) issues.push({ field: "parts", message: "Choose at least one part" });
  if (issues.length) throw new ValidationError("handovers", issues);

  const [snap, profiles, refs] = await Promise.all([
    loadSettings(ds),
    ds.repo("sapProfiles").all(),
    sheetReferences(ds),
  ]);
  const allowedRaw = snap.values["export.allowedSystems"]?.value;
  const allowed = Array.isArray(allowedRaw) ? allowedRaw.map(String) : [];
  const parts: Part[] = [];
  for (const id of input.partIds) {
    const p = await ds.repo("parts").get(id);
    if (!p) issues.push({ field: "parts", message: "A chosen part was not found - open the list again" });
    else {
      const why = exportProblem(p, input.system, allowed);
      if (why) issues.push({ field: "parts", message: why });
      parts.push(p);
    }
  }
  const sorted = [...profiles].sort((a, b) => a.name.localeCompare(b.name));
  const profileIds = new Set(parts.map((p) => p.sap_profile_id ?? sorted[0]?.id ?? ""));
  if (profileIds.size > 1)
    issues.push({ field: "parts", message: "The parts use different SAP profiles - export them separately" });
  const profile = sorted.find((p) => p.id === [...profileIds][0]) ?? sorted[0];
  if (!profile) issues.push({ field: "parts", message: "No SAP profile - set one up in Settings first" });
  if (issues.length) throw new ValidationError("handovers", issues);

  const groupMeaning = new Map(refs.materialGroups);
  const pattern = String(snap.values["export.fileName"]?.value ?? "");
  const fileName =
    format === "script"
      ? await freeRequestName(ds, input.now, input.system)
      : exportFileName(pattern, { date: input.now, system: input.system });
  const defaults = defaultsRows(
    (profile!.values ?? {}) as Record<string, { value?: unknown; note?: string | null }>,
    input.system,
  );
  const handover = await ds.repo("handovers").create({
    sap_system: input.system,
    part_ids: parts.map((p) => p.id),
    file_name: fileName,
    exported_by: input.user,
    exported_at: input.now.toISOString(),
  } as never);
  try {
    const when = input.now.toISOString().slice(0, 16).replace("T", " ");
    const bytes =
      format === "script"
        ? new TextEncoder().encode(
            buildRequestFile({
              system: input.system,
              logon: logonEntry(defaultsOf(defaults), input.system),
              created: when,
              by: input.user,
              settings: defaultsOf(defaults),
              parts: await requestParts(ds, parts, input.now),
            }),
          )
        : await buildSapWorkbook(await input.template(), {
            system: input.system,
            when,
            parts: parts.map((p) => exportRow(p as never, (c) => groupMeaning.get(c) ?? "")),
            defaults,
            ...refs,
          });
    await ds.repo("handovers").update(
      handover.id,
      {
        mime: format === "script" ? REQUEST_MIME : XLSX_MIME,
        size: bytes.length,
        content: toBase64(bytes),
      } as never,
      handover.version,
    );
    const done: Part[] = [];
    try {
      for (const p of parts) {
        done.push(
          await ds
            .repo("parts")
            .update(p.id, { status: "in_handover", handover_batch_id: handover.id } as never, p.version),
        );
        await ds.log({
          entity: "parts",
          record_id: p.id,
          action: "transition",
          summary: `Ready for SAP -> Sent to SAP (${format === "script" ? "Create in SAP, " : ""}${fileName})`,
        });
      }
    } catch (e) {
      for (const p of done)
        await ds
          .repo("parts")
          .update(p.id, { status: "ready_for_sap", handover_batch_id: null } as never, p.version);
      throw e;
    }
    return { parts: done, fileName, bytes };
  } catch (e) {
    const cur = await ds.repo("handovers").get(handover.id);
    if (cur) await ds.repo("handovers").remove(cur.id, cur.version);
    throw e;
  }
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
  /** the right Create in SAP is missing: no file at all */
  noRight: boolean;
}

/** Excel workflow (M9.7): the request files for these parts, one per SAP system. */
export async function requestFilesFor(
  ds: DataService,
  partIds: readonly string[],
  input: { user: string; can: (p: Permission) => boolean; now: Date },
): Promise<SapFiles> {
  const out: SapFiles = { files: [], failed: [], noRight: false };
  const bySystem = new Map<string, string[]>();
  for (const id of partIds) {
    const p = await ds.repo("parts").get(id);
    if (p?.status === "ready_for_sap")
      bySystem.set(p.sap_system ?? "", [...(bySystem.get(p.sap_system ?? "") ?? []), id]);
  }
  if (!bySystem.size) return out;
  if (!input.can("sap.create")) return { ...out, noRight: true };
  for (const [system, ids] of [...bySystem].sort(([a], [b]) => a.localeCompare(b)))
    try {
      out.files.push(
        await exportForSap(ds, { ...input, system, partIds: ids, template: fetchTemplate, format: "script" }),
      );
    } catch (e) {
      const reason =
        e instanceof ValidationError
          ? [...new Set(e.issues.map((i) => i.message))].join(" ")
          : e instanceof Error
            ? e.message
            : String(e);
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

/** When, by whom and in which file a part was sent to SAP (the export record itself is never shown). */
export interface SentInfo {
  at: string;
  by: string;
  file: string;
  /** false when the file content is not kept */
  hasFile: boolean;
}

/** Sent info per export record id (parts carry it in handover_batch_id). */
export async function sentInfo(ds: DataService): Promise<Map<string, SentInfo>> {
  const rows = await ds.repo("handovers").all();
  return new Map(
    rows.map((r) => [
      r.id,
      { at: r.exported_at ?? "", by: r.exported_by ?? "", file: r.file_name ?? "", hasFile: !!r.content },
    ]),
  );
}

/** The file a part was sent to SAP in. */
export async function sentFile(ds: DataService, part: { handover_batch_id?: string | null }) {
  const h = part.handover_batch_id ? await ds.repo("handovers").get(part.handover_batch_id) : null;
  if (!h?.content) throw new Error("The file this part was sent in is not kept");
  return { name: h.file_name, mime: h.mime ?? XLSX_MIME, bytes: fromBase64(h.content) };
}
