import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { REF_TABLES, type RefEntity } from "../../src/domain/reference-config";
import { SCHEMA } from "../../src/domain/schema";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { APP_NOTE, BUILTIN_NOTE } from "../../src/seed/glossary-builtin";
import { ensureSeeded } from "../../src/seed/load-seed";
import type { SeedFile } from "../../src/seed/seed-format";
import type { DataService } from "../../src/services/data-service";
import {
  applyImport,
  compareImport,
  IMPORTERS,
  keyField,
  previewImport,
} from "../../src/services/import-service";
import { createLocalDataService } from "../../src/services/service-factory";

const ref = resolve(import.meta.dirname, "../../../samples/reference");
const seed = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "../../public/seed/seed.json"), "utf8"),
) as SeedFile;
const ctx = { now: () => new Date("2026-12-02T10:00:00Z"), user: () => "import@test" };
const fileOf = (e: RefEntity) => ({
  name: IMPORTERS[e].file,
  bytes: new Uint8Array(readFileSync(resolve(ref, IMPORTERS[e].file))),
});
/** Lists that were an Excel file before; the machine manufacturers are in m14.test.ts. */
const entities = REF_TABLES.map((r) => r.entity).filter((e) => e !== "machineNames");
/** Seed rows that come from the file (the glossary also has built-in / app terms, decision 55). */
const KEPT = new Set([BUILTIN_NOTE, APP_NOTE]);
const fromFile = (e: RefEntity) =>
  (seed.entities[e] as Record<string, unknown>[]).filter(
    (r) => e !== "glossary" || !KEPT.has(String(r.note ?? "")),
  );
const fields = (e: RefEntity) => Object.keys(SCHEMA[e].fields);
const pick = (e: RefEntity, r: Record<string, unknown>) =>
  Object.fromEntries(fields(e).map((f) => [f, r[f] ?? null]));

async function seeded(): Promise<DataService> {
  const ds = createLocalDataService(new MemoryDriver(), ctx);
  await ensureSeeded(ds, async () => structuredClone(seed));
  return ds;
}

describe("import from the real files", () => {
  it.each(entities)(
    "%s: importing its file on top of the seed changes nothing",
    async (e) => {
      const ds = await seeded();
      const p = await previewImport(ds, e, fileOf(e));
      expect(p.problems).toEqual([]);
      expect({ added: p.added.length, changed: p.changed, removed: p.removed.length }).toEqual({
        added: 0,
        changed: [],
        removed: 0,
      });
      expect(p.unchanged).toBe(fromFile(e).length);
      expect(p.sha256).toMatch(/^[0-9a-f]{64}$/);
    },
    30_000,
  );

  it.each(entities)(
    "%s: importing into an empty list gives exactly the seed rows",
    async (e) => {
      const ds = await seeded();
      // aliases need the suppliers; everything else starts empty
      for (const r of await ds.repo(e).all()) await ds.repo(e).remove(r.id, r.version);
      const p = await previewImport(ds, e, fileOf(e));
      expect(p.added).toHaveLength(fromFile(e).length);
      await applyImport(ds, p, { deleteMissing: true });
      const kf = keyField(e);
      const sort = (rows: Record<string, unknown>[]) =>
        rows.map((r) => pick(e, r)).sort((a, b) => String(a[kf]).localeCompare(String(b[kf])));
      expect(sort((await ds.repo(e).all()) as never)).toEqual(sort(fromFile(e) as never));
    },
    30_000,
  );
});

describe("import: compare, apply, audit", () => {
  const stored = (over: Record<string, unknown>[]) =>
    over.map((r, i) => ({ id: `C-${i}`, version: 1, active: true, language: null, class_type: null, ...r }));

  it("finds new, changed (field by field), unchanged and missing rows by key (any case)", () => {
    const existing = stored([
      { class_name: "ECL_B_00000001", keyword: "A" },
      { class_name: "ECL_B_00000002", keyword: "B" },
      { class_name: "ECL_B_00000003", keyword: "C" },
    ]);
    const r = compareImport(
      "classes",
      [
        { class_name: "ecl_b_00000001", keyword: "A", active: true },
        { class_name: "ECL_B_00000002", keyword: "B new", active: true },
        { class_name: "ECL_B_00000004", keyword: "D", active: true },
      ],
      existing as never,
    );
    expect(r.unchanged).toBe(1);
    expect(r.changed.map((c) => [c.key, c.fields])).toEqual([
      ["ECL_B_00000002", { keyword: ["B", "B new"] }],
    ]);
    expect(r.added.map((a) => a.class_name)).toEqual(["ECL_B_00000004"]);
    expect(r.removed.map((x) => x.class_name)).toEqual(["ECL_B_00000003"]);
    expect(r.problems).toEqual([]);
  });

  it("reports bad rows with their line in the file, and duplicate keys", () => {
    const r = compareImport(
      "classes",
      [
        { class_name: "ECL_B_00000001", keyword: "A", active: true },
        { class_name: "X", keyword: "", active: true },
        { class_name: "ECL_B_00000001", keyword: "again", active: true },
      ],
      [],
    );
    expect(r.problems).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ row: 3, field: "keyword" }),
        expect.objectContaining({ row: 3, field: "class_name", message: expect.stringMatching(/ECL_B_/) }),
        expect.objectContaining({
          row: 4,
          field: "class_name",
          message: expect.stringMatching(/also in row 2/),
        }),
      ]),
    );
  });

  it("applies changes with audit entries; can keep missing rows; refuses a file with problems", async () => {
    const ds = await seeded();
    const before = await ds.repo("audit").count();
    const p = await previewImport(ds, "exchangeRates", {
      name: "rates.txt",
      bytes: new TextEncoder().encode("# test\nUSD=0,95\nGBP=1.17\n"),
    });
    expect(p.changed.map((c) => c.fields)).toEqual([{ rate_to_eur: [0.92, 0.95] }]);
    expect(p.added.map((a) => a.currency)).toEqual(["GBP"]);
    expect(p.removed.map((x) => x.currency).sort()).toEqual(["CHF", "JPY"]);
    expect(await applyImport(ds, p, { deleteMissing: false })).toEqual({
      added: 1,
      changed: 1,
      removed: 0,
      deactivated: 0,
    });
    expect((await ds.repo("exchangeRates").all()).map((r) => r.currency).sort()).toEqual([
      "CHF",
      "GBP",
      "JPY",
      "USD",
    ]);
    const log = (await ds.repo("audit").all({ entity: "exchangeRates" })).filter(
      (a) => a.action === "import",
    );
    const summary = log.find((a) => a.summary?.startsWith("Imported rates.txt"))!;
    expect(summary.summary).toBe("Imported rates.txt: 1 new, 1 changed, 0 deleted, 0 unchanged");
    expect((summary.changes as Record<string, unknown[]>).sha256?.[1]).toMatch(/^[0-9a-f]{64}$/);
    expect(await ds.repo("audit").count()).toBe(before + 3); // bulk add + 1 update + import summary

    const bad = await previewImport(ds, "exchangeRates", {
      name: "bad.txt",
      bytes: new TextEncoder().encode("EUR=1\n"),
    });
    expect(bad.problems[0]?.message).toMatch(/base currency/);
    await expect(applyImport(ds, bad, { deleteMissing: true })).rejects.toThrow(/problems/);
  });

  it("deletes missing rows when asked (decision 19)", async () => {
    const ds = await seeded();
    const p = await previewImport(ds, "exchangeRates", {
      name: "r.txt",
      bytes: new TextEncoder().encode("USD=0.92"),
    });
    expect(await applyImport(ds, p, { deleteMissing: true })).toEqual({
      added: 0,
      changed: 0,
      removed: 2,
      deactivated: 0,
    });
    expect(await ds.repo("exchangeRates").count()).toBe(1);
  });

  it("the wrong file gives a clear message", async () => {
    const ds = await seeded();
    await expect(previewImport(ds, "classes", fileOf("toolLines"))).rejects.toThrow(
      /Tool_lines.xlsx cannot be read as Material_Code.xlsx/,
    );
    await expect(
      previewImport(ds, "classes", { name: "x.xlsx", bytes: new Uint8Array([1, 2, 3]) }),
    ).rejects.toThrow(/cannot be read/);
    await expect(
      previewImport(ds, "exchangeRates", { name: "e.txt", bytes: new Uint8Array() }),
    ).rejects.toThrow(/no rows/);
  });

  it("a changed row in the meantime stops the import with a conflict; importing again finishes it", async () => {
    const ds = await seeded();
    const p = await previewImport(ds, "exchangeRates", {
      name: "r.txt",
      bytes: new TextEncoder().encode("USD=0.95\nJPY=0.0061\nCHF=1.06"),
    });
    const usd = (await ds.repo("exchangeRates").all({ currency: "USD" }))[0]!;
    await ds.repo("exchangeRates").update(usd.id, { rate_to_eur: 0.93 }, usd.version);
    await expect(applyImport(ds, p, { deleteMissing: true })).rejects.toThrow();
    const again = await previewImport(ds, "exchangeRates", {
      name: "r.txt",
      bytes: new TextEncoder().encode("USD=0.95\nJPY=0.0061\nCHF=1.06"),
    });
    await applyImport(ds, again, { deleteMissing: true });
    expect((await ds.repo("exchangeRates").all({ currency: "USD" }))[0]!.rate_to_eur).toBe(0.95);
  });
});
