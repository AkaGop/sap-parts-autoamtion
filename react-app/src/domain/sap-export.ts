/**
 * What the text file for the SAP script needs besides the parts (M5.2, M8.2): the values of the SAP profile, and why a
 * part cannot go into a file. Pure.
 */
import type { Defaults } from "./sap-values";
import { trimText } from "./text";

const str = trimText;

export interface DefaultsRow {
  setting: string;
  value: string;
  note: string;
}

/**
 * The Defaults sheet: every profile value in profile order, lists as "C48, P50". allowed_systems is set to
 * the file's system, so it is refused in the other one.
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
    rows.push({ setting: "allowed_systems", value: system, note: "Set by the app (this file)" });
  return rows;
}

export function defaultsOf(rows: readonly DefaultsRow[]): Defaults {
  return Object.fromEntries(rows.map((r) => [r.setting, r.value]));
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
  if (part.sap_system !== system) return `${name} is for ${part.sap_system}, the file is for ${system}`;
  if (allowed.length && !allowed.includes(system))
    return `SAP system ${system} is not allowed (Settings > Text file for SAP: ${allowed.join(", ")})`;
  return "";
}
