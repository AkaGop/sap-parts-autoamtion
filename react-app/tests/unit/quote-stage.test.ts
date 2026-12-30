import { describe, expect, it } from "vitest";
import { quoteStage, quoteStages } from "../../src/domain/quote-stage";

const p = (id: string, status: string, more = {}) => ({ id, status, quote_id: "Q1", ...more });

describe("where a quote stands (M9.8)", () => {
  it("counts every part once, cancelled ones not at all", () => {
    const s = quoteStage([
      p("1", "to_fill"),
      p("2", "ready_for_sap"),
      p("3", "in_handover", { handover_batch_id: "H1" }),
      p("4", "in_handover", { handover_batch_id: "H1" }),
      p("5", "ready_for_sap", { sap_message: "Vendor is blocked" }),
      p("6", "ready_for_sap", { sap_message: "Already in SAP as 100" }),
      p("7", "created"),
      p("8", "cancelled"),
    ]);
    expect(s).toEqual({
      parts: 7,
      toFill: ["1"],
      noFile: ["2"],
      waiting: ["3", "4"],
      failed: ["5"],
      duplicate: ["6"],
      created: ["7"],
      runs: ["H1"],
      done: false,
    });
  });

  it("is done when all parts are created or already in SAP, and only with at least one part", () => {
    const created = p("1", "created");
    const there = p("2", "ready_for_sap", { sap_message: "Already in SAP as 100" });
    expect(quoteStage([created, there]).done).toBe(true);
    expect(quoteStage([created, p("3", "to_fill")]).done).toBe(false);
    expect(quoteStage([created, p("3", "cancelled")]).done).toBe(true);
    expect(quoteStage([p("3", "cancelled")]).done).toBe(false);
    expect(quoteStage([]).done).toBe(false);
  });

  it("a failed part that is corrected again waits for its values, not for SAP", () => {
    const s = quoteStage([p("1", "to_fill", { sap_message: "Vendor is blocked" })]);
    expect([s.toFill, s.failed]).toEqual([["1"], []]);
  });

  it("groups the parts by quote and leaves out parts without one", () => {
    const m = quoteStages([
      p("1", "created"),
      p("2", "to_fill", { quote_id: "Q2" }),
      p("3", "created", { quote_id: null }),
    ]);
    expect([...m.keys()]).toEqual(["Q1", "Q2"]);
    expect([m.get("Q1")!.done, m.get("Q2")!.done]).toEqual([true, false]);
  });
});
