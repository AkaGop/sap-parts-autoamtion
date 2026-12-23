/** M12.4: rows changed by hand in the SharePoint lists are found; what the app saved itself is not. */
import { beforeEach, describe, expect, it } from "vitest";
import { MemoryListClient } from "../../src/repositories/sharepoint/list-client";
import type { DataService } from "../../src/services/data-service";
import { createSharePointDataService } from "../../src/services/service-factory";
import { ensureSeeded } from "../../src/seed/load-seed";
import { sampleSeed } from "../sample/sample-db";

let client: MemoryListClient;
let ds: DataService;
beforeEach(async () => {
  client = new MemoryListClient();
  ds = createSharePointDataService(client, {
    now: () => new Date("2026-12-23T11:00:00Z"),
    user: () => "k@x",
  });
});
const item = (list: string, n = 0) => [...client.lists.get(list)!.values()][n] as Record<string, unknown>;

describe("changes made outside the app", () => {
  it("finds nothing in what the app wrote: sample data, updates, files, the audit log", async () => {
    await ensureSeeded(ds, async () => sampleSeed());
    const p = (await ds.repo("parts").all())[0]!;
    await ds.repo("parts").update(p.id, { price: 12.345, remarks: "a\n b  c" } as never, p.version);
    const r = await ds.checkOutside!();
    expect(r.rows).toEqual([]);
    expect(r.checked).toBeGreaterThan(1000);
    expect(r.withoutChecksum).toBe(0);
  }, 30_000);

  it("finds each kind, with who and when, never an id as name", async () => {
    for (const n of ["One", "Two", "Three", "Four", "Five"])
      await ds.repo("suppliers").create({ supplier_no: n, name: n, city: "Leoben" });
    const S = "SAP_Suppliers";
    item(S, 0).city = "Wien";
    item(S, 1).data_json = String(item(S, 1).data_json).replace("Leoben", "Graz");
    item(S, 2).data_json = "{broken";
    Object.assign(item(S, 3), { Editor: { DisplayName: "Sam" }, Modified: "2026-12-23T12:00:00Z" });
    item(S, 3).name = "Changed";
    await client.create(S, { Title: "by hand" });
    await client.create(S, { ...item(S, 4) });
    item("SAP_AuditLog", 0).data_json = String(item("SAP_AuditLog", 0).data_json).replace("k@x", "someone@x");
    const { rows } = await ds.checkOutside!();
    expect(rows.map((r) => [r.name, r.kind, r.columns.join()])).toEqual(
      expect.arrayContaining([
        ["One", "column", "city"],
        ["Two", "changed", "city"],
        ["Three", "damaged", ""],
        ["Four", "column", "name"],
        ["", "added", ""],
        ["Five", "twice", ""],
      ]),
    );
    expect(rows.find((r) => r.name === "Four")).toMatchObject({ by: "Sam", at: "2026-12-23T12:00:00Z" });
    expect(rows.filter((r) => r.entity === "audit")).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toMatch(/(SP|HO|Q)-\d{4}/);
  });

  it("rows from before the checksum are counted, not reported", async () => {
    await ds.repo("suppliers").create({ supplier_no: "1", name: "One" });
    const it0 = item("SAP_Suppliers");
    const old = JSON.parse(String(it0.data_json)) as Record<string, unknown>;
    delete old.$sum;
    it0.data_json = JSON.stringify(old);
    const r = await ds.checkOutside!();
    expect(r.rows).toEqual([]);
    expect(r.withoutChecksum).toBe(1);
  });
});
