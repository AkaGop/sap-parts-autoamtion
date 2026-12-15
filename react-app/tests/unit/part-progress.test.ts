import { NO_RULES } from "../../src/domain/part-checks";
import { partProgress } from "../../src/domain/part-progress";
import { SAMPLE_PARTS } from "../sample/sample-parts";

const full = SAMPLE_PARTS.find((p) => p.status === "ready_for_sap")! as unknown as Record<string, unknown>;

describe("part progress (M7.6)", () => {
  it("counts required fields and keeps empty fields apart from real mistakes", () => {
    const p = partProgress({ status: "to_fill", desc_en: "Bottom Frame", base_uom: "PCS" }, NO_RULES);
    expect(p.total).toBe(12);
    expect(p.filled).toBe(2);
    expect(p.missing[0]).toBe("desc_de");
    expect(p.errors).toEqual([]);
  });

  it("a complete part misses nothing; a too long or not confirmed text is a mistake to fix", () => {
    const part = { ...full, status: "to_fill" };
    expect(partProgress(part, NO_RULES)).toMatchObject({ missing: [], errors: [] });
    const fields = (p: object) => partProgress(p as never, NO_RULES).errors.map((e) => e.field);
    expect(fields({ ...part, desc_en: "x".repeat(45) })).toEqual(["desc_en"]);
    expect(fields({ ...part, de_state: "suggested" })).toEqual(["desc_de"]);
  });
});
