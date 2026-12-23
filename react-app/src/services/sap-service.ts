/** The MM01 copy view of a part (decision 63). */
import { charmapPairs, mm01Screens, partToRow, type CopyScreen, type Defaults } from "../domain/sap-values";
import { TEMPLATE_COLUMNS } from "../domain/sap-template";
import type { RecordOf } from "../domain/types";
import { FIXED_PROFILE } from "../domain/fixed-values";
import { withReorderPoint } from "../domain/reorder-point";
import type { DataService } from "./data-service";
import { loadSettings } from "./settings-service";

type Part = RecordOf<"parts">;

export interface SapContext {
  defaults: Defaults;
  charmap: [string, string][];
  /** SAP systems parts may be exported to; empty = all */
  allowedSystems: string[];
  profiles: Map<string, RecordOf<"sapProfiles">>;
}

export async function loadSapContext(ds: DataService): Promise<SapContext> {
  const [profiles, charMap, snap] = await Promise.all([
    ds.repo("sapProfiles").all(),
    ds.repo("charMap").all(),
    loadSettings(ds),
  ]);
  const sorted = [...profiles].sort((a, b) => a.name.localeCompare(b.name));
  const allowed = snap.values["export.allowedSystems"]?.value;
  return {
    defaults: profileDefaults(sorted[0] ?? null),
    charmap: charmapPairs(charMap, TEMPLATE_COLUMNS),
    allowedSystems: Array.isArray(allowed) ? allowed.map(String) : [],
    profiles: new Map(sorted.map((p) => [p.id, p])),
  };
}

export function profileDefaults(p: RecordOf<"sapProfiles"> | null): Defaults {
  const out: Defaults = {};
  for (const [k, v] of Object.entries((p?.values ?? {}) as Record<string, { value?: unknown }>))
    out[k] = v?.value === null || v?.value === undefined ? "" : String(v.value).trim();
  return { ...out, ...FIXED_PROFILE };
}

/** "" = the part may go to its SAP system; otherwise why not (setting "Allowed SAP systems"). */
export function systemProblem(part: Pick<Part, "sap_system">, allowed: readonly string[]): string {
  if (!part.sap_system) return "No SAP system set";
  if (allowed.length && !allowed.includes(part.sap_system))
    return `SAP system ${part.sap_system} is not allowed (Settings > General: ${allowed.join(", ")})`;
  return "";
}

/** The part screen by screen for MM01, with the defaults of its SAP profile. */
export function partScreens(ctx: SapContext, part: Part, today: Date): CopyScreen[] {
  const prof = part.sap_profile_id ? ctx.profiles.get(part.sap_profile_id) : undefined;
  const d = prof ? profileDefaults(prof) : ctx.defaults;
  const row = partToRow(withReorderPoint(part) as unknown as Record<string, unknown>);
  return mm01Screens(row, d, ctx.charmap, today);
}
