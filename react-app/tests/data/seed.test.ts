import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { buildSeed } from "../../src/seed/build-seed";
import { ensureSeeded, resetTestData, SEEDED_KEY } from "../../src/seed/load-seed";
import type { SeedFile } from "../../src/seed/seed-format";
import { createLocalDataService } from "../../src/services/service-factory";

const ref = resolve(import.meta.dirname, "../../../samples/reference");
const committed = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "../../public/seed/seed.json"), "utf8"),
) as SeedFile;
const ctx = { now: () => new Date("2026-12-02T10:00:00Z"), user: () => "seed@test" };

describe("seed data from the real Excel files", () => {
  it("public/seed/seed.json is up to date (run npm run seed)", async () => {
    const fresh = await buildSeed(
      (f) => new Uint8Array(readFileSync(resolve(ref, f))),
      (f) => readFileSync(resolve(ref, f), "utf8"),
    );
    expect(JSON.parse(JSON.stringify(fresh))).toEqual(committed);
  }, 30_000);

  it("has the expected counts (same as the Excel files and the Python tool)", () => {
    const n = Object.fromEntries(Object.entries(committed.entities).map(([k, v]) => [k, v.length]));
    expect(n).toMatchObject({
      classes: 289,
      suppliers: 3552, // 3391 + 161 numbers with unreadable names (decision 51)
      glossary: 322, // 264 terms + 7 learned (Excel) + 46 built into the Python tool + 5 app terms
      materialGroups: 8,
      charMap: 9,
      sapProfiles: 1,
      exchangeRates: 3,
      supplierAliases: 4,
      toolLines: 115, // Python: 110 lines + 5 groups
    });
  });

  it("loads completely into an empty database (every record passes the schema checks)", async () => {
    const ds = createLocalDataService(new MemoryDriver(), ctx);
    expect(await ensureSeeded(ds, async () => structuredClone(committed))).toBe("seeded");
    expect(await ds.repo("suppliers").count()).toBe(3552);
    const profile = (await ds.repo("sapProfiles").all())[0]!;
    expect(profile.plant).toBe("0230");
    expect((profile.values as Record<string, { value: string }>).storage_loc?.value).toBe("023E");
  }, 30_000);

  it("loads only once, and reset loads it again", async () => {
    const ds = createLocalDataService(new MemoryDriver(), ctx);
    const small: SeedFile = {
      format: 1,
      source: "t",
      entities: { classes: [{ class_name: "A", keyword: "a", active: true }] },
    };
    await ensureSeeded(ds, async () => small);
    expect(await ensureSeeded(ds, async () => small)).toBe("present");
    await ds.repo("classes").create({ class_name: "B", keyword: "b", active: true });
    await resetTestData(ds, async () => small);
    expect((await ds.repo("classes").all()).map((c) => c.class_name)).toEqual(["A"]);
    expect(await ds.repo("settings").count({ key: SEEDED_KEY })).toBe(1);
  });

  it("refuses an unknown seed format", async () => {
    const ds = createLocalDataService(new MemoryDriver(), ctx);
    await expect(ensureSeeded(ds, async () => ({ format: 2 }) as unknown as SeedFile)).rejects.toThrow(
      /format/,
    );
  });
});
