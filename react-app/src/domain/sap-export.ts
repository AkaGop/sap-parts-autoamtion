/**
 * Export for SAP (M5.2, decision 64): the rows of the SP_input_template "Parts" sheet for a hand-over batch,
 * the "Defaults" sheet from the SAP profile and the file name. Pure; the workbook is written by
 * sap-export-service.ts on the real template, so the Python Spare_Part_Creator reads it unchanged.
 */
import { partToRow, type Defaults } from "./sap-values";
import { TEMPLATE_COLUMNS } from "./sap-template";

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

function str(v: unknown): string {
  return v === null || v === undefined ? "" : String(v).trim();
}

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
 * the batch's system so the Python tool refuses the file in the other system.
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
    rows.push({ setting: "allowed_systems", value: system, note: "Set by Export for SAP (this batch)" });
  return rows;
}

export function defaultsOf(rows: readonly DefaultsRow[]): Defaults {
  return Object.fromEntries(rows.map((r) => [r.setting, r.value]));
}

/** "SP_input_{date}_{system}.xlsx" with {date} = YYYY-MM-DD, {system}, {batch}. */
export function exportFileName(
  pattern: string,
  input: { date: Date; system: string; batch: string },
): string {
  const date = input.date.toISOString().slice(0, 10);
  const name = (pattern || "SP_input_{date}_{system}.xlsx")
    .replaceAll("{date}", date)
    .replaceAll("{system}", input.system)
    .replaceAll("{batch}", input.batch)
    .replace(/[\\/:*?"<>|]/g, "_");
  return /\.xlsx$/i.test(name) ? name : `${name}.xlsx`;
}

/** Why a part cannot go into the batch ("" = it can). */
export function exportProblem(
  part: { id: string; status: string; sap_system?: string | null },
  system: string,
  allowed: readonly string[],
): string {
  if (part.status !== "ready_for_sap") return `${part.id} is not Ready for SAP (${part.status})`;
  if (!part.sap_system) return `${part.id} has no SAP system`;
  if (part.sap_system !== system) return `${part.id} is for ${part.sap_system}, the batch is for ${system}`;
  if (allowed.length && !allowed.includes(system))
    return `SAP system ${system} is not allowed for export (Settings > Export for SAP: ${allowed.join(", ")})`;
  return "";
}
