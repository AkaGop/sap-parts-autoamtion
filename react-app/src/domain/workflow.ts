/**
 * Part status machine (ARCHITECTURE.md section 5, decision 56).
 *
 *   To fill --submit--> Ready for SAP --text file--> Sent to SAP --result--> Created
 *   send back: Ready for SAP -> To fill (to change a part SAP did not create)
 *   cancel: To fill / Ready for SAP -> Cancelled (with a reason); reopen: Cancelled -> To fill
 *
 * One way of working since M9.8 (decision 92): no approval step. Pure rules: which action is allowed for a status, a
 * permission and the check result. The service (workflow-service.ts) applies them, writes the part and the audit entry.
 */
import type { Permission } from "./permissions";
import type { PartStatus } from "./types";

export const PART_ACTIONS = ["submit", "send_back", "cancel", "reopen"] as const;
export type PartAction = (typeof PART_ACTIONS)[number];

interface ActionDef {
  from: readonly PartStatus[];
  permission: Permission;
  /** needs a reason (min. length from the setting workflow.cancelReasonMin) */
  reason: boolean;
  /** all checks must pass (red errors block, orange warnings do not) */
  needsChecks: boolean;
}

export const ACTIONS: Record<PartAction, ActionDef> = {
  submit: { from: ["to_fill"], permission: "parts.submit", reason: false, needsChecks: true },
  send_back: {
    from: ["ready_for_sap"],
    permission: "parts.send_back",
    reason: false,
    needsChecks: false,
  },
  cancel: {
    from: ["to_fill", "ready_for_sap"],
    permission: "parts.cancel",
    reason: true,
    needsChecks: false,
  },
  reopen: { from: ["cancelled"], permission: "parts.cancel", reason: false, needsChecks: false },
};

/** Statuses in which the form can be edited (with parts.edit). Created: admin correction only. */
export const EDITABLE_STATUSES: ReadonlySet<string> = new Set(["to_fill"]);
export const LOCKED_STATUSES: ReadonlySet<string> = new Set(["created"]);

export function targetStatus(action: PartAction): PartStatus {
  switch (action) {
    case "submit":
      return "ready_for_sap";
    case "send_back":
    case "reopen":
      return "to_fill";
    case "cancel":
      return "cancelled";
  }
}

export interface ActionContext {
  status: string;
  can: (p: Permission) => boolean;
  /** number of red errors of the live checks */
  errors: number;
  reason?: string;
  reasonMin: number;
}

/** Why the action is not possible ("" = allowed). */
export function blockReason(action: PartAction, c: ActionContext): string {
  const def = ACTIONS[action];
  if (!def.from.includes(c.status as PartStatus)) return `not possible in status ${c.status}`;
  if (!c.can(def.permission)) return `you do not have the right "${def.permission}"`;
  if (def.needsChecks && c.errors > 0) return `${c.errors} check error(s) must be fixed first`;
  if (def.reason && c.reason !== undefined) {
    const n = [...c.reason.trim()].length;
    if (n < Math.max(1, c.reasonMin))
      return `enter a reason (at least ${Math.max(1, c.reasonMin)} characters, now ${n})`;
  }
  return "";
}

/** Actions to show for a part (allowed by status and permission; checks / reason are told on click). */
export function visibleActions(status: string, can: (p: Permission) => boolean): PartAction[] {
  return PART_ACTIONS.filter(
    (a) => ACTIONS[a].from.includes(status as PartStatus) && can(ACTIONS[a].permission),
  );
}
