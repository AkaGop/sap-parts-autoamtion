import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { UNREADABLE_SUPPLIER } from "../../src/domain/reference-parsers";
import { nameTokens, SupplierIndex, supplierNumberIn } from "../../src/domain/supplier-match";
import type { SeedFile } from "../../src/seed/seed-format";

interface Case {
  name?: string;
  names?: string[];
  country: string;
  find?: string[];
  best: string | null;
  candidates: string[];
}
const fx = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "../fixtures/python/supplier_match.json"), "utf8"),
) as { cases: Case[] };
const seed = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "../../public/seed/seed.json"), "utf8"),
) as SeedFile;
const index = new SupplierIndex(seed.entities.suppliers as never);

describe("supplier match = Python SupplierMaster", () => {
  it("searches the same 3,391 named suppliers; the 161 unreadable numbers exist but are never offered", () => {
    expect(index.recs.filter((r) => r.name !== UNREADABLE_SUPPLIER)).toHaveLength(3391);
    const unreadable = index.recs.filter((r) => r.name === UNREADABLE_SUPPLIER);
    expect(unreadable).toHaveLength(161);
    expect(unreadable.every((r) => r.tok.length === 0 && r.st === "")).toBe(true);
    expect(index.get("365042")?.name).toBe(UNREADABLE_SUPPLIER);
    expect(index.find("name unreadable export")).toEqual([]);
  });

  it("a deactivated supplier is found by number, never by name", () => {
    const rows = [
      { supplier_no: "1001", name: "OMRON AT", country: "AT", active: false },
      { supplier_no: "1002", name: "OMRON JP", country: "JP" },
    ];
    const ix = new SupplierIndex(rows);
    expect(ix.get("1001")?.name).toBe("OMRON AT");
    expect(ix.best(["OMRON JP"]).match?.no).toBe("1002");
    expect(ix.find("omron").map((c) => c.rec.no)).toEqual(["1002"]);
  });

  it.each(fx.cases.filter((c) => c.name !== undefined).map((c) => [c.name!, c.country, c] as const))(
    "find(%j, %j)",
    (name, country, c) => {
      const found = index.find(name, country);
      // Same candidates ...
      expect(found.map((x) => x.rec.no).sort()).toEqual([...c.find!].sort());
      // ... and Python's order never puts a lower score first (ties: decision 46).
      const score = new Map(found.map((x) => [x.rec.no, x.score]));
      const seq = c.find!.map((no) => score.get(no)!);
      expect(seq).toEqual([...seq].sort((a, b) => b - a));
      const best = index.best([name], country);
      expect(best.match?.no ?? null).toBe(c.best);
      expect(best.candidates.map((x) => x.rec.no).sort()).toEqual([...c.candidates].sort());
    },
  );

  it.each(fx.cases.filter((c) => c.names).map((c) => [c.names!.join(" + "), c] as const))(
    "best(%s)",
    (_, c) => {
      const best = index.best(c.names!, c.country);
      expect(best.match?.no ?? null).toBe(c.best);
      expect(best.candidates.map((x) => x.rec.no).sort()).toEqual([...c.candidates].sort());
    },
  );

  it("name tokens drop legal forms and punctuation, & is AND (dropped)", () => {
    expect(nameTokens("Festo AG & Co. KG")).toEqual(["FESTO"]);
    expect(nameTokens("Gebr. Schmid GmbH")).toEqual(["SCHMID"]);
    expect(nameTokens("Bürkert Fluid-Control")).toEqual(["BÜRKERT", "FLUID", "CONTROL"]);
    expect(nameTokens(null)).toEqual([]);
  });

  it("supplier number from a label", () => {
    expect(supplierNumberIn("467470 | HIRATA CORPORATION | JP")).toBe("467470");
    expect(supplierNumberIn(" 467470")).toBe("467470");
    expect(supplierNumberIn("abc")).toBe("abc");
    expect(supplierNumberIn("123")).toBe("123");
  });
});
