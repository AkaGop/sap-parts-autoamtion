/** M5.1: Ready-for-SAP queue, SAP system rules, MM01 copy view (decision 63). */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { ensureSeeded } from "../../src/seed/load-seed";
import type { SeedFile } from "../../src/seed/seed-format";
import type { DataService } from "../../src/services/data-service";
import { loadSapContext, partScreens, sapQueue, systemProblem } from "../../src/services/sap-service";
import { createLocalDataService } from "../../src/services/service-factory";
import { loadSettings, saveSetting } from "../../src/services/settings-service";

const seed = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "../../public/seed/seed.json"), "utf8"),
) as SeedFile;
const today = new Date(2026, 11, 2, 12);
let ds: DataService;
beforeEach(async () => {
  ds = createLocalDataService(new MemoryDriver(), { now: () => today, user: () => "kelly@x.invalid" });
  await ensureSeeded(ds, async () => structuredClone(seed));
});

describe("SAP hand-over", () => {
  it("lists the Ready-for-SAP parts", async () => {
    const q = await sapQueue(ds);
    expect(q.map((p) => p.status)).toEqual(["ready_for_sap", "ready_for_sap", "ready_for_sap"]);
    expect(q.map((p) => p.sap_system).sort()).toEqual(["C48", "P50", "P50"]);
  });

  it("checks the SAP system against the allowed systems", async () => {
    expect(systemProblem({ sap_system: "C48" }, [])).toBe("");
    expect(systemProblem({ sap_system: "C48" }, ["P50"])).toMatch(/C48 is not allowed/);
    expect(systemProblem({ sap_system: "" as never }, [])).toBe("No SAP system set");
    const snap = await loadSettings(ds);
    await saveSetting(ds, "export.allowedSystems", ["P50"], snap);
    expect((await loadSapContext(ds)).allowedSystems).toEqual(["P50"]);
  });

  it("shows the part screen by screen in MM01 order with the profile defaults", async () => {
    const ctx = await loadSapContext(ds);
    expect(ctx.charmap.find(([c]) => c === "Use for (en)")).toEqual(["Use for (en)", "lines"]);
    const part = (await sapQueue(ds)).find((p) => p.sap_system === "P50")!;
    const screens = partScreens(ctx, part, today);
    expect(screens.map((s) => s.id)).toEqual([
      "initial",
      "org",
      "basic1",
      "descriptions",
      "classification",
      "purchasing",
      "foreignTrade",
      "poText",
      "mrp1",
      "mrp2",
      "mrp3",
      "forecast",
      "plant2",
      "wm1",
      "accounting1",
      "costing1",
      "valNew",
      "valUnv",
    ]);
    const v = (screen: string, key: string) =>
      screens.find((s) => s.id === screen)!.fields.find((f) => f.key === key);
    expect(v("org", "plant")!.value).toBe("0230");
    expect(v("basic1", "desc_en")).toMatchObject({ value: part.desc_en, tech: "MAKT-MAKTX" });
    expect(v("basic1", "valid_from")!.value).toBe("02.12.2026");
    expect(v("descriptions", "desc_DE")!.value).toBe(part.desc_de);
    expect(v("descriptions", "desc_KO")!.value).toBe(part.desc_en);
    expect(v("classification", "class_name")!.value).toBe(part.class_name);
    expect(v("classification", "char_use for (en)")).toMatchObject({
      label: "Use for (en)",
      value: part.use_for,
    });
    expect(v("purchasing", "batch_managed")).toMatchObject({ kind: "check", value: "X" });
    expect(v("purchasing", "mfr_part_no")!.value).toBe(part.mfr_part_no);
    expect(v("poText", "po_en")!.value).toBe(`${part.mfr_part_no}\n${part.desc_en}`);
    expect(v("accounting1", "moving_price")!.value).toBe(String(part.price).replace(".", ","));
    expect(v("valNew", "val_type")!.value).toBe("NEW");
    expect(v("valUnv", "moving_price")).toMatchObject({ tech: "MBEW-VERPR", value: "0" });
    expect(v("valUnv", "price_control")!.value).toBe("V");
    if (!part.comm_code) expect(v("foreignTrade", "comm_code")!.kind).toBe("proposed");
  });
});
