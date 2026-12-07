/**
 * Export for SAP (M5.2, decision 64): the rows of the SP_input_template "Parts" sheet for one export,
 * the "Defaults" sheet from the SAP profile and the file name. Pure; the workbook is written by
 * sap-export-service.ts on the real template, so the Python Spare_Part_Creator reads it unchanged.
 */
import { partToRow, type Defaults } from "./sap-values";
import { TEMPLATE_COLUMNS } from "./sap-template";
import { trimText } from "./text";

export type ExportCell = string | number | null;

/** Header -> value for one part (output columns stay empty; the Python tool fills them). */
export function exportRow(
  part: Record<string, unknown>,
  groupMeaning: (code: string) => string = () => "",
): Record<string, ExportCell> {
  const r = partToRow(part) as Record<string, string | number>;
  const mg = String(part.material_group ?? "");
  const meaning = mg ? groupMeaning(mg) : "";
  const values: Record<string, ExportCell> = {
    ...r,
    create: "Y",
    material_group: mg && meaning ? `${mg} - ${meaning}` : mg,
    ignore_dup: part.create_anyway ? "Y" : "",
    src_desc: str(part.src_desc),
    src_mfr_part: str(part.src_mfr_part),
    src_qty: num(part.src_qty),
    mnt_engineer: str(part.mnt_engineer),
    src_ref: str(part.src_ref) || str(part.id),
  };
  const out: Record<string, ExportCell> = {};
  for (const c of TEMPLATE_COLUMNS) {
    if (c.output) continue;
    const v = values[c.key];
    out[c.header] = v === "" || v === undefined ? null : NUMERIC.has(c.key) ? num(v) : v;
  }
  return out;
}

const NUMERIC = new Set(["reorder_point", "planned_deliv_time", "price", "moq", "src_qty"]);

const str = trimText;

function num(v: unknown): number | string | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : String(v);
}

export interface DefaultsRow {
  setting: string;
  value: string;
  note: string;
}

/**
 * The Defaults sheet: every profile value in profile order, lists as "C48, P50". allowed_systems is set to
 * the export's system so the Python tool refuses the file in the other system.
 */
export function defaultsRows(
  values: Record<string, { value?: unknown; note?: string | null } | undefined>,
  system: string,
): DefaultsRow[] {
  const rows: DefaultsRow[] = [];
  let hasAllowed = false;
  for (const [setting, v] of Object.entries(values)) {
    if (!setting) continue;
    let value = Array.isArray(v?.value) ? v.value.map(String).join(", ") : str(v?.value);
    if (setting === "allowed_systems") {
      value = system;
      hasAllowed = true;
    }
    rows.push({ setting, value, note: str(v?.note) });
  }
  if (!hasAllowed)
    rows.push({ setting: "allowed_systems", value: system, note: "Set by Export for SAP (this export)" });
  return rows;
}

export function defaultsOf(rows: readonly DefaultsRow[]): Defaults {
  return Object.fromEntries(rows.map((r) => [r.setting, r.value]));
}

export const DEFAULT_EXPORT_FILE = "SP_input_{date}_{time}_{system}.xlsx";

/**
 * "SP_input_{date}_{time}_{system}.xlsx" with {date} = YYYY-MM-DD, {time} = HHMM (UTC, so two exports on one
 * day get different names), {system}. {batch} (old saved patterns) means the same as {time}.
 */
export function exportFileName(pattern: string, input: { date: Date; system: string }): string {
  const iso = input.date.toISOString();
  const time = iso.slice(11, 13) + iso.slice(14, 16);
  const name = (pattern || DEFAULT_EXPORT_FILE)
    .replaceAll("{date}", iso.slice(0, 10))
    .replaceAll("{time}", time)
    .replaceAll("{batch}", time)
    .replaceAll("{system}", input.system)
    .replace(/[\\/:*?"<>|]/g, "_");
  return /\.xlsx$/i.test(name) ? name : `${name}.xlsx`;
}

/** Why a part cannot be exported for this system ("" = it can). Parts are named by their description. */
export function exportProblem(
  part: { id: string; status: string; sap_system?: string | null; desc_en?: unknown; mfr_part_no?: unknown },
  system: string,
  allowed: readonly string[],
): string {
  const name = `"${trimText(part.desc_en) || trimText(part.mfr_part_no) || "New part"}"`;
  if (part.status !== "ready_for_sap") return `${name} is not Ready for SAP (${part.status})`;
  if (!part.sap_system) return `${name} has no SAP system`;
  if (part.sap_system !== system) return `${name} is for ${part.sap_system}, the export is for ${system}`;
  if (allowed.length && !allowed.includes(system))
    return `SAP system ${system} is not allowed for export (Settings > Export for SAP: ${allowed.join(", ")})`;
  return "";
}
