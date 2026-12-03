import { NO_RULES } from "../../src/domain/part-checks";
import { nextStep, partProgress } from "../../src/domain/part-progress";
import { DEMO_PARTS } from "../../src/seed/demo-parts";

const full = DEMO_PARTS.find((p) => p.status === "ready_for_sap")! as unknown as Record<string, unknown>;

describe("part progress and next step (M7.6)", () => {
  it("counts required fields and keeps empty fields apart from real mistakes", () => {
    const fresh = { status: "to_fill", desc_en: "Bottom Frame", base_uom: "PCS" };
    const p = partProgress(fresh, NO_RULES);
    expect(p.total).toBe(12);
    expect(p.filled).toBe(2);
    expect(p.missing).toContain("desc_de");
    expect(p.missing[0]).toBe("desc_de");
    expect(p.errors).toEqual([]);
    expect(nextStep(fresh, p)).toEqual({ key: "missing", count: 10, field: "desc_de" });
  });

  it("a complete part is ready to submit; a too long text is a mistake to fix", () => {
    const part = { ...full, status: "to_fill" };
    const ok = partProgress(part, NO_RULES);
    expect(ok.missing).toEqual([]);
    expect(nextStep(part, ok)).toEqual({ key: "submit" });
    const long = { ...part, desc_en: "x".repeat(45) };
    const bad = partProgress(long, NO_RULES);
    expect(bad.missing).toEqual([]);
    expect(nextStep(long, bad)).toMatchObject({ key: "fix", count: 1, field: "desc_en" });
  });

  it("unconfirmed suggestions count as mistakes", () => {
    const part = { ...full, status: "to_fill", de_state: "suggested" };
    expect(nextStep(part, partProgress(part, NO_RULES))).toMatchObject({ key: "fix", field: "desc_de" });
  });

  it("names the next step for every status", () => {
    const s = (status: string, extra = {}) => nextStep({ ...full, status, ...extra }, null);
    expect(s("ready_for_check")).toEqual({ key: "approve" });
    expect(s("ready_for_sap")).toEqual({ key: "export" });
    expect(s("in_handover")).toEqual({ key: "sapNumber" });
    expect(s("created", { sap_matnr: "6024242" })).toEqual({ key: "done", sap: "6024242" });
    expect(s("cancelled")).toEqual({ key: "cancelled" });
  });
});
