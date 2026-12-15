/**
 * Status changes of a part (M3.4): checks the rules of workflow.ts again (status, right, check errors, reason),
 * writes the part (version-checked) and one "transition" audit entry with the reason.
 */
import { checkPart, suggestionIssues, type PartRules } from "../domain/part-checks";
import { partProgress } from "../domain/part-progress";
import { SCHEMA, type FieldDef } from "../domain/schema";
import type { Permission } from "../domain/permissions";
import type { RecordOf } from "../domain/types";
import { ACTIONS, blockReason, targetStatus, type PartAction } from "../domain/workflow";
import { ValidationError } from "../repositories/errors";
import type { DataService } from "./data-service";
import { getSetting } from "./settings-service";

type Part = RecordOf<"parts">;
const FIELD_LABELS = Object.fromEntries(
  Object.entries(SCHEMA.parts.fields as Record<string, FieldDef>).map(([k, d]) => [k, d.label]),
);

export interface ActionInput {
  can: (p: Permission) => boolean;
  user: string;
  rules: PartRules;
  reason?: string;
  now?: Date;
}

/** Red check errors of a saved part (the same checks as the form). */
export function partErrors(part: Part, rules: PartRules): number {
  const row = part as unknown as Record<string, unknown>;
  return [...suggestionIssues(row), ...checkPart(row, rules).issues].filter((i) => i.level === "error")
    .length;
}

const day = (d: Date) => d.toISOString().slice(0, 10);

export async function runAction(
  ds: DataService,
  part: Part,
  action: PartAction,
  input: ActionInput,
): Promise<Part> {
  const def = ACTIONS[action];
  const reasonMin = def.reason ? await getSetting<number>(ds, "workflow.cancelReasonMin") : 0;
  const reason = def.reason ? (input.reason ?? "").trim().replace(/\s+/g, " ") : undefined;
  const why = blockReason(action, {
    status: part.status,
    can: input.can,
    errors: def.needsChecks ? partErrors(part, input.rules) : 0,
    reason: def.reason ? (reason ?? "") : undefined,
    reasonMin,
  });
  if (why)
    throw new ValidationError("parts", [
      { field: def.reason && /reason/.test(why) ? "reason" : "status", message: why },
    ]);

  // the Excel workflow has no approval: a complete part goes straight into the SAP file (decision 91)
  const approval =
    action === "submit" &&
    (await getSetting<boolean>(ds, "workflow.approval")) === true &&
    (await getSetting<boolean>(ds, "workflow.toFillExcel")) !== true;
  const to = targetStatus(action, approval);
  const now = (input.now ?? new Date()).toISOString();
  const patch: Record<string, unknown> = { status: to };
  if (action === "submit")
    Object.assign(patch, {
      submitted_by: input.user,
      submitted_at: now,
      approved_by: null,
      approved_at: null,
    });
  if (action === "approve") Object.assign(patch, { approved_by: input.user, approved_at: now });
  if (action === "send_back") {
    const line = `${day(new Date(now))} ${input.user}: sent back - ${reason}`;
    Object.assign(patch, {
      approved_by: null,
      approved_at: null,
      remarks: part.remarks ? `${part.remarks}\n${line}` : line,
    });
  }
  if (action === "cancel")
    Object.assign(patch, { cancel_reason: reason, cancelled_by: input.user, cancelled_at: now });
  if (action === "reopen")
    Object.assign(patch, { cancel_reason: null, cancelled_by: null, cancelled_at: null });

  const saved = await ds.repo("parts").update(part.id, patch as never, part.version);
  await ds.log({
    entity: "parts",
    record_id: part.id,
    action: "transition",
    summary: `${action}: ${part.status} -> ${to}${reason ? ` (${reason})` : ""}`,
    changes: { status: [part.status, to], ...(reason ? { reason: [null, reason] } : {}) },
  });
  return saved;
}

/**
 * Excel workflow (decision 91): there is no Ready for check, so parts still waiting there from before go on -
 * complete ones to Ready for SAP, the others back to To fill. Returns how many were moved.
 */
export async function releaseWaiting(
  ds: DataService,
  parts: readonly Part[],
  input: ActionInput,
): Promise<number> {
  if (!input.can("parts.submit")) return 0;
  let moved = 0;
  for (const part of parts) {
    if (part.status !== "ready_for_check") continue;
    const to = partErrors(part, input.rules) ? "to_fill" : "ready_for_sap";
    try {
      await ds.repo("parts").update(part.id, { status: to } as never, part.version);
    } catch {
      continue; // changed by someone else just now: taken the next time the list is opened
    }
    moved++;
    await ds.log({
      entity: "parts",
      record_id: part.id,
      action: "transition",
      summary: `Excel workflow has no check step: ready_for_check -> ${to}`,
      changes: { status: ["ready_for_check", to] },
    });
  }
  return moved;
}

export interface SubmitManyResult {
  submitted: Part[];
  /** parts that stay where they are, with the reason in plain words */
  kept: { part: Part; reason: string }[];
}

/** Submit selected (M7.6): each part separately; incomplete ones stay in To fill with the reason. */
export async function submitMany(
  ds: DataService,
  parts: Part[],
  input: ActionInput,
): Promise<SubmitManyResult> {
  const out: SubmitManyResult = { submitted: [], kept: [] };
  for (const part of parts) {
    if (part.status !== "to_fill") {
      out.kept.push({ part, reason: "not in To fill" });
      continue;
    }
    const missing = partProgress(part as unknown as Record<string, unknown>, input.rules);
    if (missing.missing.length || missing.errors.length) {
      const names = missing.missing.map((f) => FIELD_LABELS[f] ?? f);
      out.kept.push({
        part,
        reason: names.length
          ? `${names.length} field(s) missing: ${names.slice(0, 3).join(", ")}${names.length > 3 ? ", ..." : ""}`
          : missing.errors[0]!.message,
      });
      continue;
    }
    try {
      out.submitted.push(await runAction(ds, part, "submit", input));
    } catch (e) {
      out.kept.push({ part, reason: e instanceof Error ? e.message : String(e) });
    }
  }
  return out;
}
