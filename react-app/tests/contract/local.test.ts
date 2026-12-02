import "fake-indexeddb/auto";
import { ENTITY_NAMES } from "../../src/domain/schema";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { IndexedDbDriver } from "../../src/repositories/local/indexeddb-driver";
import { createLocalDataService } from "../../src/services/service-factory";
import { runRepositoryContract } from "./repository-contract";

const ctx = { now: () => new Date("2026-12-02T10:00:00Z"), user: () => "tester@example.com" };
let n = 0;

runRepositoryContract("local / memory", async () => createLocalDataService(new MemoryDriver(), ctx));
runRepositoryContract("local / IndexedDB", async () =>
  createLocalDataService(new IndexedDbDriver(ENTITY_NAMES, `test-db-${++n}`), ctx),
);

describe("IndexedDB driver", () => {
  it("keeps data across a new connection (page reload)", async () => {
    const name = `persist-${++n}`;
    const a = createLocalDataService(new IndexedDbDriver(ENTITY_NAMES, name), ctx);
    const s = await a.repo("suppliers").create({ supplier_no: "1", name: "One" });
    const b = createLocalDataService(new IndexedDbDriver(ENTITY_NAMES, name), ctx);
    expect(await b.repo("suppliers").get(s.id)).toEqual(s);
  });

  it("hands out unique counter values for quick parallel creates", async () => {
    const ds = createLocalDataService(new IndexedDbDriver(ENTITY_NAMES, `par-${++n}`), ctx);
    const base = { status: "to_fill", plant: "0230", sap_system: "P50", de_state: "empty" } as const;
    const ids = await Promise.all(
      Array.from({ length: 10 }, () =>
        ds
          .repo("parts")
          .create(base)
          .then((p) => p.id),
      ),
    );
    expect(new Set(ids).size).toBe(10);
  });

  it("clear empties one table or everything", async () => {
    const driver = new IndexedDbDriver(ENTITY_NAMES, `clear-${++n}`);
    await driver.put("suppliers", { id: "a" });
    await driver.put("classes", { id: "b" });
    await driver.clear("suppliers");
    expect(await driver.getAll("suppliers")).toEqual([]);
    expect(await driver.getAll("classes")).toHaveLength(1);
    await driver.clear();
    expect(await driver.getAll("classes")).toEqual([]);
    await expect(driver.getAll("nope")).rejects.toThrow(/Unknown table/);
  });
});
