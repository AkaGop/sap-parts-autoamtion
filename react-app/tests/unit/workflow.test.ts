/** Status machine: every action x every status x right / checks / reason (decision 56). */
import { describe, expect, it } from "vitest";
import { PART_STATUSES } from "../../src/domain/schema";
import { ACTIONS, blockReason, PART_ACTIONS, targetStatus, visibleActions } from "../../src/domain/workflow";

const all = () => true;
const none = () => false;
const ALLOWED: Record<string, string[]> = {
  submit: ["to_fill"],
  send_back: ["ready_for_sap"],
  cancel: ["to_fill", "ready_for_sap"],
  reopen: ["cancelled"],
};

describe("workflow rules", () => {
  const grid = PART_ACTIONS.flatMap((a) => PART_STATUSES.map((s) => [a, s] as const));
  it.each(grid)("%s from %s", (action, status) => {
    const ok = ALLOWED[action]!.includes(status);
    const why = blockReason(action, { status, can: all, errors: 0, reason: "valid reason", reasonMin: 5 });
    expect(why === "").toBe(ok);
    if (ok) {
      expect(
        blockReason(action, { status, can: none, errors: 0, reason: "valid reason", reasonMin: 5 }),
      ).toMatch(new RegExp(`right "${ACTIONS[action].permission.replace(".", "\\.")}"`));
      expect(visibleActions(status, all)).toContain(action);
    } else expect(visibleActions(status, all)).not.toContain(action);
  });

  it("only the needed right shows an action", () => {
    expect(visibleActions("to_fill", (p) => p === "parts.submit")).toEqual(["submit"]);
    expect(visibleActions("created", all)).toEqual([]);
    expect(visibleActions("in_handover", all)).toEqual([]);
  });

  it("submit needs passed checks; only cancel needs a reason", () => {
    expect(blockReason("submit", { status: "to_fill", can: all, errors: 2, reasonMin: 5 })).toMatch(
      /2 check error/,
    );
    expect(
      blockReason("cancel", { status: "to_fill", can: all, errors: 9, reason: "dup", reasonMin: 5 }),
    ).toMatch(/at least 5 characters, now 3/);
    expect(blockReason("send_back", { status: "ready_for_sap", can: all, errors: 0, reasonMin: 5 })).toBe("");
    expect(
      blockReason("cancel", { status: "to_fill", can: all, errors: 9, reason: "duplicate", reasonMin: 5 }),
    ).toBe("");
  });

  it("there is no approval: a complete part goes straight to Ready for SAP", () => {
    expect(PART_ACTIONS.map((a) => [a, targetStatus(a)])).toEqual([
      ["submit", "ready_for_sap"],
      ["send_back", "to_fill"],
      ["cancel", "cancelled"],
      ["reopen", "to_fill"],
    ]);
  });
});
