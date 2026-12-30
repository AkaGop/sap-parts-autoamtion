/**
 * How far a part is (M7.6, decision 74): required fields filled, and the next step in plain words.
 * Uses the same checks as the form (checkPartFields + the suggestion checks); empty required fields are counted
 * separately from real mistakes, so a fresh part reads "3 fields missing" instead of "3 errors".
 */
import { suggestionIssues, type PartIssue, type PartRules } from "./part-checks";
import { checkPartFields, REQUIRED_FIELDS } from "./reorder-point";

export interface PartProgress {
  filled: number;
  total: number;
  /** required fields still empty, in form order */
  missing: string[];
  /** real mistakes (red): wrong values, too long, unconfirmed suggestions */
  errors: PartIssue[];
}

export function partProgress(part: Record<string, unknown>, rules: PartRules): PartProgress {
  const issues = [...suggestionIssues(part), ...checkPartFields(part, rules).issues].filter(
    (i) => i.level === "error",
  );
  const missing = issues.filter((i) => i.code === "required").map((i) => i.field);
  return {
    total: REQUIRED_FIELDS.length,
    filled: REQUIRED_FIELDS.length - REQUIRED_FIELDS.filter((f) => missing.includes(f)).length,
    missing,
    errors: issues.filter((i) => i.code !== "required"),
  };
}
