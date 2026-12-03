/** M7.2: SharePoint storage details - item layout, files in parts, parallel edits, id claims, cache, a full flow. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ENTITY_NAMES, SCHEMA } from "../../src/domain/schema";
import { ConflictError } from "../../src/repositories/errors";
import { MemoryListClient } from "../../src/repositories/sharepoint/list-client";
import { columnsOf, FILES_LIST, PART_CHARS, SUPPORT_LISTS } from "../../src/repositories/sharepoint/mapping";
import { SharePointDriver } from "../../src/repositories/sharepoint/sharepoint-driver";
import { ensureSeeded } from "../../src/seed/load-seed";
import type { SeedFile } from "../../src/seed/seed-format";
import { listMaster } from "../../src/services/masterlist-service";
import { exportCandidates, exportForSap, handoverFile } from "../../src/services/sap-export-service";
import { enterSapNumber } from "../../src/services/sap-results-service";
import { createSharePointDataService } from "../../src/services/service-factory";

const root = resolve(import.meta.dirname, "../..");
const ctx = (user = "kelly@x.invalid") => ({ now: () => new Date("2026-12-03T11:00:00Z"), user: () => user });
const all = () => true;

describe("columns", () => {
  // internal names SharePoint lists already have (a column with such a name cannot be created)
  const RESERVED = [
    "id",
    "title",
    "created",
    "modified",
    "author",
    "editor",
    "attachments",
    "contenttype",
    "order",
    "guid",
    "path",
    "fileref",
    "fileleafref",
    "linktitle",
    "edit",
    "docicon",
    "owshiddenversion",
    "_uiversionstring",
  ];
  it.each([
    ...ENTITY_NAMES.map((e) => [SCHEMA[e].list, columnsOf(e)] as const),
    ...SUPPORT_LISTS.map((l) => [l.list, l.columns] as const),
  ])("%s: names SharePoint accepts", (_l, cols) => {
    for (const c of cols) {
      expect(RESERVED, c.name).not.toContain(c.name.toLowerCase());
      expect(c.name.length, c.name).toBeLessThanOrEqual(32);
      expect(c.name, c.name).toMatch(/^[a-z][a-z0-9_]*$/);
    }
  });
});

describe("items", () => {
  it("Title + app_id hold the app id, mirror columns are typed, data_json is the record", async () => {
    const client = new MemoryListClient();
    const ds = createSharePointDataService(client, ctx());
    const p = await ds.repo("parts").create({
      status: "to_fill",
      plant: "0230",
      sap_system: "P50",
      de_state: "empty",
      desc_en: "Valve",
      price: 12.5,
    } as never);
    const [item] = await client.read("SAP_Parts");
    expect(item).toMatchObject({
      Title: p.id,
      app_id: p.id,
      status: { Value: "to_fill" },
      price: 12.5,
      version: 1,
    });
    expect(JSON.parse(String(item!.data_json))).toEqual(p);
    expect(await ds.repo("parts").get(p.id)).toEqual(p);
  });

  it("file content goes to SAP_Files in parts, is read with get, not with all, and is not rewritten unchanged", async () => {
    const client = new MemoryListClient();
    const ds = createSharePointDataService(client, ctx());
    const big = "A".repeat(PART_CHARS * 2 + 10);
    const q = await ds.repo("quotes").create({ file_name: "x.pdf", kind: "pdf", content: big } as never);
    const [item] = await client.read("SAP_Quotes");
    expect(String(item!.data_json)).not.toContain("AAAA");
    expect(await client.read(FILES_LIST)).toHaveLength(3);
    expect((await ds.repo("quotes").get(q.id))!.content).toBe(big);
    expect((await ds.repo("quotes").all())[0]!.content).toBeNull();

    const parts = (await client.read(FILES_LIST)).map((x) => x.ID);
    const cur = (await ds.repo("quotes").get(q.id))!;
    await ds.repo("quotes").update(q.id, { supplier_name: "Stepan" } as never, cur.version);
    expect((await client.read(FILES_LIST)).map((x) => x.ID)).toEqual(parts); // unchanged file: no new parts

    await ds.repo("quotes").update(q.id, { content: "B".repeat(10) } as never, cur.version + 1);
    expect((await client.read(FILES_LIST)).map((p) => p.rev)).toEqual([2]); // old revision removed after
    expect((await ds.repo("quotes").get(q.id))!.content).toBe("B".repeat(10));

    await ds.repo("quotes").remove(q.id, cur.version + 2);
    expect(await client.read(FILES_LIST)).toHaveLength(0);
  });

  it("an incomplete file (a part missing) is reported as not kept, not as broken content", async () => {
    const client = new MemoryListClient();
    const ds = createSharePointDataService(client, ctx());
    const q = await ds
      .repo("quotes")
      .create({ file_name: "x.pdf", kind: "pdf", content: "C".repeat(PART_CHARS + 5) } as never);
    const [first] = await client.read(FILES_LIST);
    await client.remove(FILES_LIST, String(first!.ID));
    expect((await ds.repo("quotes").get(q.id))!.content).toBeNull();
  });
});

describe("several people at the same time", () => {
  it("a change based on an old version is refused (two browsers, one site)", async () => {
    const client = new MemoryListClient();
    const kelly = createSharePointDataService(client, ctx("kelly@x.invalid"));
    const tom = createSharePointDataService(client, ctx("tom@x.invalid"));
    const s = await kelly.repo("suppliers").create({ supplier_no: "1", name: "One" });
    await tom.repo("suppliers").update(s.id, { city: "Leoben" }, 1);
    await expect(kelly.repo("suppliers").update(s.id, { city: "Graz" }, 1)).rejects.toBeInstanceOf(
      ConflictError,
    );
    // also when the repository's own read came just before the other save (the write checks again)
    const client2 = new MemoryListClient();
    const a = createSharePointDataService(client2, ctx());
    const s2 = await a.repo("suppliers").create({ supplier_no: "2", name: "Two" });
    const driver = new SharePointDriver(client2);
    await driver.put("suppliers", { ...s2, city: "X", version: 2 } as never);
    await expect(driver.put("suppliers", { ...s2, city: "Y", version: 2 } as never)).rejects.toBeInstanceOf(
      ConflictError,
    );
  });

  it("readable ids stay unique when two people create parts at the same moment", async () => {
    const client = new MemoryListClient();
    let turn = 0;
    client.hook = async () => {
      // interleave the two clients' calls
      await new Promise((r) => setTimeout(r, (turn++ % 3) as number));
    };
    const a = createSharePointDataService(client, ctx("a@x.invalid"));
    const b = createSharePointDataService(client, ctx("b@x.invalid"));
    const base = { status: "to_fill", plant: "0230", sap_system: "P50", de_state: "empty" } as const;
    const made = await Promise.all(
      Array.from({ length: 8 }, (_, i) => (i % 2 ? a : b).repo("parts").create(base as never)),
    );
    const ids = made.map((p) => p.id);
    expect(new Set(ids).size).toBe(8);
    expect([...ids].sort()).toEqual(
      Array.from({ length: 8 }, (_, i) => `SP-2026-${String(i + 1).padStart(5, "0")}`),
    );
  });

  it("a list read is reused for a few seconds; another person's new row shows after that", async () => {
    const client = new MemoryListClient();
    let now = 0;
    const kelly = new SharePointDriver(client, { cacheMs: 10_000, clock: () => now });
    const tom = createSharePointDataService(client, ctx("tom@x.invalid"));
    expect(await kelly.getAll("suppliers")).toHaveLength(0);
    await tom.repo("suppliers").create({ supplier_no: "1", name: "One" });
    const reads = client.calls.read;
    expect(await kelly.getAll("suppliers")).toHaveLength(0);
    expect(client.calls.read).toBe(reads);
    now = 11_000;
    expect(await kelly.getAll("suppliers")).toHaveLength(1);
  });
});

describe("the app on SharePoint lists", () => {
  it("seed data, Export for SAP with the file in SAP_Files, SAP number, master list", async () => {
    const seed = JSON.parse(readFileSync(resolve(root, "public/seed/seed.json"), "utf8")) as SeedFile;
    const template = readFileSync(resolve(root, "../samples/reference/SP_input_template.xlsx"));
    const client = new MemoryListClient();
    const ds = createSharePointDataService(client, ctx());
    expect(await ensureSeeded(ds, async () => structuredClone(seed))).toBe("seeded");
    expect(await client.read("SAP_Suppliers")).toHaveLength(3552);
    const [p] = (await exportCandidates(ds, "P50")).parts;
    const r = await exportForSap(ds, {
      system: "P50",
      partIds: [p!.id],
      user: "kelly@x.invalid",
      can: all,
      now: new Date(),
      template: async () => template,
    });
    expect((await handoverFile(ds, r.handover.id)).bytes.length).toBeGreaterThan(10_000);
    expect((await client.read(FILES_LIST)).length).toBeGreaterThan(0);
    await enterSapNumber(ds, p!.id, "6025001", { user: "kelly@x.invalid", can: all, now: new Date() });
    expect((await listMaster(ds)).map((m) => m.sap_matnr)).toEqual(["6025001"]);
    expect((await ds.repo("parts").get(p!.id))!.status).toBe("created");
  });
});

describe("list definitions (sharepoint/sap-lists.json)", () => {
  it("are up to date (run npm run lists)", async () => {
    const { listDefinitionsJson } = await import("../../src/repositories/sharepoint/list-definitions");
    expect(readFileSync(resolve(root, "../sharepoint/sap-lists.json"), "utf8")).toBe(listDefinitionsJson());
  });
  it("fit SharePoint: every entity list plus SAP_Files and SAP_Counters, max. 20 indexes, unique names", async () => {
    const { buildListDefinitions } = await import("../../src/repositories/sharepoint/list-definitions");
    const defs = buildListDefinitions();
    expect(defs.map((d) => d.title)).toEqual(SharePointDriver.lists());
    for (const d of defs) {
      const names = d.fields.map((f) => /Name='([^']+)'/.exec(f)![1]);
      expect(new Set(names).size, d.title).toBe(names.length);
      expect(d.fields.filter((f) => f.includes("Indexed='TRUE'")).length, d.title).toBeLessThanOrEqual(20);
      expect(d.fields.join(""), d.title).not.toContain("Required='TRUE'");
    }
    expect(defs.find((d) => d.title === "SAP_Quotes")!.fields.join("")).not.toContain("Name='content'");
  });
});
