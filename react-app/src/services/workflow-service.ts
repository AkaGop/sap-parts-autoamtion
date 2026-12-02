/**
 * Status changes of a part (M3.4): checks the rules of workflow.ts again (status, right, check errors, reason),
 * writes the part (version-checked) and one "transition" audit entry with the reason.
 */
import { checkPart, suggestionIssues, type PartRules } from "../domain/part-checks";
import type { Permission } from "../domain/permissions";
import type { RecordOf } from "../domain/types";
import { ACTIONS, blockReason, targetStatus, type PartAction } from "../domain/workflow";
import { ValidationError } from "../repositories/errors";
import type { DataService } from "./data-service";
import { getSetting } from "./settings-service";

type Part = RecordOf<"parts">;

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

  const approval =
    action === "submit" ? (await getSetting<boolean>(ds, "workflow.approval")) === true : false;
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
