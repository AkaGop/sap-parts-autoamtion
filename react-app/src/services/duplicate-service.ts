/** Materials and settings for the duplicate check (M3.6, decision 58): master list + the other parts. */
import {
  checkDuplicates,
  duplicateFlags,
  type DupInput,
  type DupMode,
  type DupModes,
  type DupResult,
  type Material,
} from "../domain/duplicates";
import type { RecordOf } from "../domain/types";
import type { DataService } from "./data-service";
import { loadSettings } from "./settings-service";
import { trimText } from "../domain/text";

type Source = Material & { partId: string };
export interface DuplicateSource {
  materials: Source[];
  modes: DupModes;
  /** id -> description of parts (to link the hit to the part by its name, decision 74) */
  partNames: ReadonlyMap<string, string>;
}

const s = trimText;

export function buildDuplicateSource(
  parts: readonly RecordOf<"parts">[],
  master: readonly RecordOf<"masterList">[],
  modes: DupModes,
): DuplicateSource {
  const materials: Source[] = [];
  const inMaster = new Set(master.map((m) => s(m.part_id)).filter(Boolean));
  for (const m of master) {
    const matnr = s(m.sap_matnr) || `Master list ${s(m.item_no) || m.id}`;
    const base = { matnr, partNo: s(m.mfr_part_no), supplier: "", partId: s(m.part_id) };
    const texts = [...new Set([s(m.supplier_description), s(m.standard_designation)])].filter(Boolean);
    if (!texts.length) materials.push({ ...base, desc: "" });
    for (const desc of texts) materials.push({ ...base, desc });
  }
  for (const p of parts)
    if (p.status !== "cancelled" && !inMaster.has(p.id))
      materials.push({
        matnr: p.id,
        partNo: s(p.mfr_part_no),
        supplier: s(p.manufacturer_no),
        desc: s(p.desc_en),
        partId: p.id,
      });
  return { materials, modes, partNames: new Map(parts.map((p) => [p.id, s(p.desc_en) || s(p.mfr_part_no)])) };
}

/** `parts`: already loaded by the caller (the parts list), so they are not read a second time. */
export async function loadDuplicateSource(
  ds: DataService,
  loaded?: readonly RecordOf<"parts">[],
): Promise<DuplicateSource> {
  const [parts, master, snap] = await Promise.all([
    loaded ?? ds.repo("parts").all(),
    ds.repo("masterList").all(),
    loadSettings(ds),
  ]);
  const v = (k: string) => snap.values[k]?.value;
  const mode = (k: string): DupMode => (v(k) === "OFF" ? "OFF" : v(k) === "STOP" ? "STOP" : "WARN");
  const words = v("checks.similarWords");
  return buildDuplicateSource(parts, master, {
    partNo: mode("checks.duplicatePartNo"),
    description: mode("checks.duplicateDescription"),
    similarDescription: mode("checks.duplicateDescription"),
    words: typeof words === "number" ? words : 2,
  });
}

/** Full check of one part (its own row and its master-list row are left out). */
export function partDuplicates(src: DuplicateSource, partId: string, input: DupInput): DupResult {
  return checkDuplicates(
    input,
    src.materials.filter((m) => m.partId !== partId),
    src.modes,
  );
}

/** Quick list flags: part id -> the other materials with the same part number or description. */
export function listDuplicateFlags(src: DuplicateSource, parts: readonly RecordOf<"parts">[]) {
  const items = parts
    .filter((p) => p.status !== "cancelled")
    .map((p) => ({ id: p.id, matnr: p.id, partNo: s(p.mfr_part_no), supplier: "", desc: s(p.desc_en) }));
  const mine = new Map(src.materials.map((m) => [m.matnr, m.partId]));
  const flags = duplicateFlags(items, src.materials, src.modes);
  for (const [id, hits] of flags) {
    const other = hits.filter((h) => mine.get(h) !== id);
    if (other.length) flags.set(id, other);
    else flags.delete(id);
  }
  return flags;
}
