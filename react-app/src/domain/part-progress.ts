/**
 * How far a part is (M7.6, decision 74): required fields filled, and the next step in plain words.
 * Uses the same checks as the form (checkPart + the suggestion checks); empty required fields are counted
 * separately from real mistakes, so a fresh part reads "3 fields missing" instead of "3 errors".
 */
import { checkPart, PART_REQUIRED, suggestionIssues, type PartIssue, type PartRules } from "./part-checks";

export interface PartProgress {
  filled: number;
  total: number;
  /** required fields still empty, in form order */
  missing: string[];
  /** real mistakes (red): wrong values, too long, unconfirmed suggestions */
  errors: PartIssue[];
}

export function partProgress(part: Record<string, unknown>, rules: PartRules): PartProgress {
  const issues = [...suggestionIssues(part), ...checkPart(part, rules).issues].filter(
    (i) => i.level === "error",
  );
  const missing = issues.filter((i) => i.code === "required").map((i) => i.field);
  return {
    total: PART_REQUIRED.length,
    filled: PART_REQUIRED.length - PART_REQUIRED.filter((f) => missing.includes(f)).length,
    missing,
    errors: issues.filter((i) => i.code !== "required"),
  };
}

export type NextStep =
  | { key: "missing"; count: number; field: string }
  | { key: "fix"; count: number; field: string }
  | { key: "submit" }
  | { key: "approve" }
  | { key: "export" }
  | { key: "sapNumber" }
  | { key: "done"; sap: string }
  | { key: "cancelled" };

/** What has to happen next with this part. */
export function nextStep(part: Record<string, unknown>, progress: PartProgress | null): NextStep {
  switch (part.status) {
    case "to_fill":
      if (progress?.missing.length)
        return { key: "missing", count: progress.missing.length, field: progress.missing[0]! };
      if (progress?.errors.length)
        return { key: "fix", count: progress.errors.length, field: progress.errors[0]!.field };
      return { key: "submit" };
    case "ready_for_check":
      return { key: "approve" };
    case "ready_for_sap":
      return { key: "export" };
    case "in_handover":
      return { key: "sapNumber" };
    case "created":
      return { key: "done", sap: typeof part.sap_matnr === "string" ? part.sap_matnr : "" };
    default:
      return { key: "cancelled" };
  }
}
