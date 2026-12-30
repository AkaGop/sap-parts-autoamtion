/**
 * The repository contract: every backend (local memory, local IndexedDB, later SharePoint)
 * must pass exactly these tests. Call runRepositoryContract with a factory for a fresh service.
 */
import { ConflictError, NotFoundError, ValidationError } from "../../src/repositories/errors";
import { buildBackup, type Backup } from "../../src/services/backup-service";
import { freshState, startFresh } from "../../src/services/start-fresh-service";
import type { DataService } from "../../src/services/data-service";

export function runRepositoryContract(name: string, fresh: () => Promise<DataService>) {
  describe(`repository contract: ${name}`, () => {
    let ds: DataService;
    beforeEach(async () => {
      ds = await fresh();
    });

    const supplier = (no: string, extra: Record<string, unknown> = {}) => ({
      supplier_no: no,
      name: `Supplier ${no}`,
      ...extra,
    });

    it("creates with system fields and fills optional fields with null", async () => {
      const s = await ds.repo("suppliers").create(supplier("100"));
      expect(s.id).toBeTruthy();
      expect(s.version).toBe(1);
      expect(s.created_by).toBe("tester@example.com");
      expect(s.created_at).toBe("2026-12-02T10:00:00.000Z");
      expect(s.city).toBeNull();
      expect(await ds.repo("suppliers").get(s.id)).toEqual(s);
    });

    it("newest first, step by step, every row once", async () => {
      for (let i = 1; i <= 7; i++) await ds.repo("suppliers").create(supplier(String(100 + i)));
      const seen: string[] = [];
      let before: string | null = null;
      do {
        const page = await ds.repo("suppliers").newest(3, before);
        seen.push(...page.items.map((s) => s.supplier_no));
        before = page.before;
      } while (before !== null);
      expect(new Set(seen).size).toBe(7);
      expect(seen).toHaveLength(7);
      const audit = await ds.repo("audit").newest(100);
      expect(audit.items).toHaveLength(7);
      expect(audit.before).toBeNull();
    });

    it("gives parts readable ids that count up", async () => {
      const base = { status: "to_fill", plant: "0230", sap_system: "P50", de_state: "empty" } as const;
      const a = await ds.repo("parts").create(base);
      const b = await ds.repo("parts").create(base);
      expect(a.id).toBe("SP-2026-00001");
      expect(b.id).toBe("SP-2026-00002");
    });

    it("updates, raises the version and keeps untouched fields", async () => {
      const s = await ds.repo("suppliers").create(supplier("100", { city: "Leoben" }));
      const u = await ds.repo("suppliers").update(s.id, { name: "New name" }, 1);
      expect(u.version).toBe(2);
      expect(u.name).toBe("New name");
      expect(u.city).toBe("Leoben");
      expect(u.created_at).toBe(s.created_at);
    });

    it("saves a record of a newer app version and keeps the field it does not know", async () => {
      const s = await ds.repo("suppliers").create(supplier("100"));
      await ds.replaceAll!({ suppliers: [{ ...s, colour: "red" }] } as never);
      const u = await ds.repo("suppliers").update(s.id, { name: "New name" }, 1);
      expect(u).toMatchObject({ name: "New name", colour: "red" });
      await expect(ds.repo("suppliers").update(s.id, { shape: "round" } as never, 2)).rejects.toBeInstanceOf(
        ValidationError,
      );
    });

    it("refuses an update based on an old version (parallel edit)", async () => {
      const s = await ds.repo("suppliers").create(supplier("100"));
      await ds.repo("suppliers").update(s.id, { city: "A" }, 1);
      const err = await ds
        .repo("suppliers")
        .update(s.id, { city: "B" }, 1)
        .catch((e) => e);
      expect(err).toBeInstanceOf(ConflictError);
      expect((err as ConflictError<{ city: string; version: number }>).current).toMatchObject({
        city: "A",
        version: 2,
      });
      expect((await ds.repo("suppliers").get(s.id))?.city).toBe("A");
    });

    it("reports a conflict when the record was deleted meanwhile", async () => {
      const s = await ds.repo("suppliers").create(supplier("100"));
      await ds.repo("suppliers").remove(s.id, 1);
      const err = await ds
        .repo("suppliers")
        .update(s.id, { city: "B" }, 1)
        .catch((e) => e);
      expect(err).toBeInstanceOf(ConflictError);
      expect((err as ConflictError).current).toBeNull();
    });

    it("refuses delete with an old version, deletes with the current one", async () => {
      const s = await ds.repo("suppliers").create(supplier("100"));
      await ds.repo("suppliers").update(s.id, { city: "A" }, 1);
      await expect(ds.repo("suppliers").remove(s.id, 1)).rejects.toBeInstanceOf(ConflictError);
      await ds.repo("suppliers").remove(s.id, 2);
      expect(await ds.repo("suppliers").get(s.id)).toBeNull();
    });

    it("not found for an unknown id with version 0", async () => {
      await expect(ds.repo("suppliers").update("nope", { city: "x" }, 0)).rejects.toBeInstanceOf(
        NotFoundError,
      );
    });

    it("validates required fields, types, length and choices", async () => {
      await expect(ds.repo("suppliers").create({ supplier_no: "1" } as never)).rejects.toBeInstanceOf(
        ValidationError,
      );
      const err = (await ds
        .repo("parts")
        .create({
          status: "flying",
          plant: "0230",
          sap_system: "P50",
          de_state: "empty",
          desc_en: "x".repeat(41),
          price: "12",
        } as never)
        .catch((e) => e)) as ValidationError;
      expect(err).toBeInstanceOf(ValidationError);
      expect(err.issues.map((i) => i.field).sort()).toEqual(["desc_en", "price", "status"]);
    });

    it("refuses system fields and unknown fields from callers", async () => {
      await expect(
        ds.repo("suppliers").create({ ...supplier("1"), version: 9 } as never),
      ).rejects.toBeInstanceOf(ValidationError);
      await expect(
        ds.repo("suppliers").create({ ...supplier("1"), colour: "red" } as never),
      ).rejects.toBeInstanceOf(ValidationError);
    });

    it("enforces unique fields, ignoring case and spaces", async () => {
      await ds.repo("users").create({ email: "A@x.com", name: "A", roles: [], active: true });
      const err = (await ds
        .repo("users")
        .create({ email: " a@X.com ", name: "B", roles: [], active: true })
        .catch((e) => e)) as ValidationError;
      expect(err).toBeInstanceOf(ValidationError);
      expect(err.issues[0]?.field).toBe("email");
    });

    it("lists with filter, search, sort and paging", async () => {
      const r = ds.repo("suppliers");
      for (const [no, city] of [
        ["3", "Wien"],
        ["1", "Leoben"],
        ["2", "Leoben"],
        ["10", null],
      ] as const)
        await r.create(supplier(no, { city }));
      expect((await r.list({ where: { city: "Leoben" } })).total).toBe(2);
      expect(
        (await r.list({ search: { text: "PLIER 1", fields: ["name"] } })).items
          .map((s) => s.supplier_no)
          .sort(),
      ).toEqual(["1", "10"]);
      const sorted = await r.list({ orderBy: { field: "supplier_no" } });
      expect(sorted.items.map((s) => s.supplier_no)).toEqual(["1", "2", "3", "10"]);
      const byCity = await r.list({ orderBy: { field: "city", dir: "asc" } });
      expect(byCity.items.at(-1)?.city).toBeNull();
      const page = await r.list({ orderBy: { field: "supplier_no" }, offset: 1, limit: 2 });
      expect(page).toMatchObject({ total: 4, offset: 1 });
      expect(page.items.map((s) => s.supplier_no)).toEqual(["2", "3"]);
      expect(await r.count({ city: "Leoben" })).toBe(2);
      expect((await r.all()).length).toBe(4);
    });

    it("bulk-creates many records at once with one audit entry", async () => {
      const n = await ds.repo("suppliers").bulkCreate([supplier("1"), supplier("2"), supplier("3")]);
      expect(n).toBe(3);
      expect(await ds.repo("suppliers").count()).toBe(3);
      const log = await ds.repo("audit").all();
      expect(log).toHaveLength(1);
      expect(log[0]).toMatchObject({ action: "import", record_id: "*", summary: "Added 3 suppliers" });
    });

    it("bulk-create saves nothing when one row is wrong or a duplicate", async () => {
      await ds.repo("suppliers").create(supplier("1"));
      const err = (await ds
        .repo("suppliers")
        .bulkCreate([supplier("2"), supplier("2"), supplier("1"), { supplier_no: "4" } as never])
        .catch((e) => e)) as ValidationError;
      expect(err).toBeInstanceOf(ValidationError);
      expect(err.issues.map((i) => i.message)).toEqual([
        "Row 4: Name is required",
        'Row 2: Supplier number "2" already exists',
        'Row 3: Supplier number "1" already exists',
      ]);
      expect(await ds.repo("suppliers").count()).toBe(1);
    });

    it("returns copies, so changing a result does not change stored data", async () => {
      const s = await ds.repo("suppliers").create(supplier("100"));
      const got = (await ds.repo("suppliers").get(s.id))!;
      got.name = "hacked";
      expect((await ds.repo("suppliers").get(s.id))?.name).toBe("Supplier 100");
    });

    it("writes an audit entry for create, update and delete", async () => {
      const r = ds.repo("suppliers");
      const s = await r.create(supplier("100"));
      await r.update(s.id, { city: "Leoben" }, 1);
      await r.update(s.id, { city: "Leoben" }, 2); // no real change -> no entry
      await r.remove(s.id, 3);
      const log = await ds.repo("audit").all({ record_id: s.id });
      expect(log.map((a) => a.action).sort()).toEqual(["create", "delete", "update"]);
      const upd = log.find((a) => a.action === "update")!;
      expect(upd).toMatchObject({ entity: "suppliers", by: "tester@example.com", summary: "Changed city" });
      expect(upd.changes).toEqual({ city: [null, "Leoben"] });
      expect(log.find((a) => a.action === "create")!.summary).toBe(`Created ${s.id} (Supplier 100)`);
    });

    it("does not write an audit entry when a save fails", async () => {
      await ds
        .repo("suppliers")
        .create({ supplier_no: "1" } as never)
        .catch(() => {});
      expect(await ds.repo("audit").count()).toBe(0);
    });

    it("keeps the audit log read-only and accepts service entries", async () => {
      await expect(ds.repo("audit").create({} as never)).rejects.toThrow(/written by the app/);
      await ds.log({
        entity: "parts",
        record_id: "SP-2026-00001",
        action: "transition",
        summary: "to_fill -> ready_for_sap",
      });
      const [entry] = await ds.repo("audit").all();
      expect(entry).toMatchObject({ action: "transition", entity: "parts" });
      await expect(ds.repo("audit").update(entry!.id, {}, 1)).rejects.toThrow(/cannot be changed/);
      await expect(ds.repo("audit").remove(entry!.id, 1)).rejects.toThrow(/cannot be changed/);
    });

    it("start fresh: the work and the logs go, the rest stays, part numbers start again", async () => {
      const part = { status: "to_fill", plant: "0230", sap_system: "C48", de_state: "empty" } as const;
      const q = await ds.repo("quotes").create({ file_name: "a.pdf", kind: "pdf", content: "PDF1" });
      const first = await ds.repo("parts").create({ ...part, quote_id: q.id });
      await ds.repo("quoteLines").create({ quote_id: q.id, check: "OK", part_id: first.id } as never);
      await ds.repo("suppliers").create(supplier("100"));
      await ds.repo("masterList").create({ sap_matnr: "1", part_id: first.id } as never);
      await ds.repo("masterList").create({ sap_matnr: "2" } as never);
      await ds.keepError({ at: "2026-12-02T10:00:00Z", by: "x", app_version: "dev", message: "m" });
      const now = new Date("2026-12-23T11:00:00Z");
      const go = async (typed: string, backup: Backup | null) =>
        startFresh(ds, { typed, backup, user: "Kelly", now });

      await expect(go("start fresh", await buildBackup(ds, "x"))).rejects.toThrow(/START FRESH/);
      await expect(go("START FRESH", null)).rejects.toThrow(/backup/);
      const old = await buildBackup(ds, "x");
      await ds.repo("parts").update(first.id, { desc_en: "New" }, first.version);
      await expect(go("START FRESH", old)).rejects.toThrow(/older/);
      expect(await ds.repo("parts").count()).toBe(1);

      expect(await go("START FRESH", await buildBackup(ds, "x"))).toMatchObject({ parts: 1, quotes: 1 });
      for (const e of ["parts", "quotes", "quoteLines", "handovers", "attachments", "errors"] as const)
        expect(await ds.repo(e).count(), e).toBe(0);
      expect(await ds.repo("suppliers").count()).toBe(1);
      expect((await ds.repo("masterList").all()).map((m) => m.sap_matnr)).toEqual(["2"]);
      expect((await ds.repo("audit").all()).map((a) => a.summary)).toEqual([
        "Started fresh by Kelly on 2026-12-23: 1 quote(s) and 1 part(s) deleted",
      ]);
      expect((await ds.repo("parts").create(part)).id).toBe(first.id);
    });

    it("start fresh is refused as soon as a part went to P50", async () => {
      const base = { plant: "0230", de_state: "empty" } as const;
      await ds.repo("parts").create({ ...base, status: "ready_for_sap", sap_system: "P50" });
      expect((await freshState(ds)).p50).toBe(false);
      for (const status of ["in_handover", "created"] as const) {
        const p = await ds.repo("parts").create({ ...base, status, sap_system: "P50" });
        await expect(
          startFresh(ds, {
            typed: "START FRESH",
            backup: await buildBackup(ds, "x"),
            user: "K",
            now: new Date(),
          }),
        ).rejects.toThrow(/P50/);
        expect(await ds.repo("parts").count()).toBe(2);
        await ds.repo("parts").remove(p.id, p.version);
      }
    });
  });
}
