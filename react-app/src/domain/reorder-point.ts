/**
 * The reorder point in SAP (MARC-MINBE) is always the MOQ (decision 123): people fill one number, not two. The rules
 * ported from Python (part-checks.ts) still know both, so the value is set here before they run.
 */
import { checkPart, PART_REQUIRED, type PartCheck, type PartRules } from "./part-checks";

/** What must be filled in the app, in form order. */
export const REQUIRED_FIELDS: readonly string[] = PART_REQUIRED.map((f) =>
  f === "reorder_point" ? "moq" : f,
);

/** Parts SAP already got keep what was sent. */
const SENT: ReadonlySet<string> = new Set(["in_handover", "created"]);

export const withReorderPoint = <
  T extends { status?: string | null; moq?: number | null; reorder_point?: number | null },
>(
  part: T,
): T => (part.status && SENT.has(part.status) ? part : { ...part, reorder_point: part.moq ?? null });

/** The checks of a part. The MOQ is always needed; what is wrong with it is said once, at the MOQ. */
export function checkPartFields(input: Record<string, unknown>, rules: PartRules): PartCheck {
  const check = checkPart({ ...input, reorder_point: input.moq }, { ...rules, moqRequired: true });
  const issues = check.issues
    .filter((i) => i.field !== "reorder_point")
    // empty like any other required field, so it counts as missing and not as a mistake
    .map((i) => (i.code === "moq_empty" ? { ...i, code: "required" } : i));
  return { ...check, issues };
}
