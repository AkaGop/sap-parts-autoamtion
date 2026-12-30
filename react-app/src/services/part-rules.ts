/** Build the live-check rules for the part form from the reference lists and the settings (M3.2). */
import { ClassSuggester } from "../domain/class-suggest";
import { allowedMaterialGroups, ClassIndex, type PartRules } from "../domain/part-checks";
import { MATERIAL_GROUP_SPEC, USE_FOR_MAX } from "../domain/fixed-values";
import { SupplierIndex } from "../domain/supplier-match";
import { Translator } from "../domain/translator";
import { buildToolLines } from "../domain/use-for";
import type { RecordOf } from "../domain/types";
import type { DataService } from "./data-service";
import { loadDuplicateSource, type DuplicateSource } from "./duplicate-service";
import { loadSettings } from "./settings-service";

export interface PartLists {
  rules: PartRules;
  /** active material groups allowed for spare parts: code -> meaning */
  materialGroups: Map<string, string>;
  /** active tool line codes (for the Use for picker), groups included */
  lineCodes: { code: string; meaning: string; kind: string }[];
  /** EN -> DE and DE -> EN suggestions from the glossary (M3.3) */
  translator: Translator;
  /** classes for a description, from earlier parts and the class names (M9.12) */
  classTips: ClassSuggester;
  /** master list + other parts for the duplicate warning (M3.6) */
  duplicates: DuplicateSource;
}

/** The reference lists and settings the checks of a part need. */
async function loadRuleLists(ds: DataService) {
  const [classes, lines, suppliers, groups, snap] = await Promise.all([
    ds.repo("classes").all(),
    ds.repo("toolLines").all(),
    ds.repo("suppliers").all(),
    ds.repo("materialGroups").all(),
    loadSettings(ds),
  ]);
  const off = <T extends { active?: boolean | null }>(rows: T[], key: (r: T) => string) =>
    new Set(rows.filter((r) => r.active === false).map(key));
  const all = <T>(rows: T[]) => rows.map((r) => ({ ...r, active: true }));
  const rows = lines as unknown as Parameters<typeof buildToolLines>[0];
  const rules: PartRules = {
    // deactivated rows stay valid for old parts; the check warns (decision 54)
    classes: classes.length ? new ClassIndex(all(classes)) : null,
    toolLines: lines.length ? buildToolLines(all(rows)) : null,
    inactive: {
      classes: off(classes, (c) => c.class_name.trim().toUpperCase()),
      lines: off(lines, (l) => l.code.trim().toUpperCase()),
      groups: off(groups, (g) => g.code),
    },
    suppliers: suppliers.length ? new SupplierIndex(suppliers) : null,
    supplierStrict: snap.values["checks.supplierStrict"]!.value !== false,
    materialGroups: allowedMaterialGroups(MATERIAL_GROUP_SPEC, groups, true),
    useForRequired: true,
    moqRequired: true,
    useForMax: USE_FOR_MAX,
  };
  return { rules, classes, lines, groups };
}

/** Only the rules, for a service that checks a part again before it writes. */
export const loadCheckRules = async (ds: DataService): Promise<PartRules> => (await loadRuleLists(ds)).rules;

/** `parts`: pass them when already loaded (the parts list), so the duplicate check does not read them again. */
export async function loadPartRules(
  ds: DataService,
  parts?: readonly RecordOf<"parts">[],
): Promise<PartLists> {
  const known = parts ?? (await ds.repo("parts").all());
  const [{ rules, classes, lines, groups }, glossary, duplicates] = await Promise.all([
    loadRuleLists(ds),
    ds.repo("glossary").all(),
    loadDuplicateSource(ds, known),
  ]);
  return {
    rules,
    materialGroups: allowedMaterialGroups(MATERIAL_GROUP_SPEC, groups),
    translator: new Translator(glossary),
    classTips: new ClassSuggester(classes, known),
    duplicates,
    lineCodes: lines
      .filter((l) => l.active !== false)
      .map((l) => ({ code: l.code, meaning: l.meaning ?? "", kind: l.kind }))
      .sort((a, b) => a.code.localeCompare(b.code)),
  };
}
