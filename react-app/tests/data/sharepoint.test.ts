/** M7.2: SharePoint storage details - item layout, files in parts, parallel edits, id claims, cache, a full flow. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ENTITY_NAMES, SCHEMA } from "../../src/domain/schema";
import { ConflictError } from "../../src/repositories/errors";
import { MemoryListClient } from "../../src/repositories/sharepoint/list-client";
import {
  columnsOf,
  FILES_LIST,
  indexFilter,
  PART_CHARS,
  SUPPORT_LISTS,
} from "../../src/repositories/sharepoint/mapping";
import { SharePointDriver } from "../../src/repositories/sharepoint/sharepoint-driver";
import { ensureSeeded } from "../../src/seed/load-seed";
import { listMaster } from "../../src/services/masterlist-service";
import { exportForSap, sentFile } from "../../src/services/sap-export-service";
import { enterSapNumber } from "../../src/services/sap-results-service";
import { createSharePointDataService } from "../../src/services/service-factory";
import { readyParts, sampleSeed } from "../sample/sample-db";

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
    expect(JSON.parse(String(item!.data_json))).toEqual({
      ...p,
      $save: expect.any(String),
      $sum: expect.any(String),
    });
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
    expect((await client.read(FILES_LIST)).map((p) => p.content)).toEqual(["B".repeat(10)]); // old one removed after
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
    const kelly = new SharePointDriver(client, { cacheMs: 5_000, clock: () => now });
    const tom = createSharePointDataService(client, ctx("tom@x.invalid"));
    expect(await kelly.getAll("suppliers")).toHaveLength(0);
    await tom.repo("suppliers").create({ supplier_no: "1", name: "One" });
    const reads = client.calls.read;
    expect(await kelly.getAll("suppliers")).toHaveLength(0);
    expect(client.calls.read).toBe(reads);
    now = 11_000;
    expect(await kelly.getAll("suppliers")).toHaveLength(1);
  });

  describe("reads only what is needed", () => {
    const line = (quote: string, n: number) => ({ quote_id: quote, pos: String(n), check: "OK" }) as never;
    const setup = async () => {
      const client = new MemoryListClient();
      const tom = createSharePointDataService(client, ctx("tom@x.invalid"));
      const filters: unknown[] = [];
      const read = client.read.bind(client);
      client.read = (list, where) => {
        filters.push(where);
        return read(list, where);
      };
      return { client, tom, filters };
    };

    it("the lines of one quote are asked by the indexed column, and are the same rows", async () => {
      const { client, tom, filters } = await setup();
      for (const [q, n] of [
        ["Q-1", 1],
        ["Q-2", 1],
        ["Q-1", 2],
      ] as const)
        await tom.repo("quoteLines").create(line(q, n));
      const kelly = createSharePointDataService(client, ctx());
      filters.length = 0;
      expect((await kelly.repo("quoteLines").all({ quote_id: "Q-1" })).map((l) => l.quote_id)).toEqual([
        "Q-1",
        "Q-1",
      ]);
      expect(await kelly.repo("quoteLines").count({ quote_id: "Q-2" })).toBe(1);
      expect(filters).toEqual([{ quote_id: "Q-1" }, { quote_id: "Q-2" }]);
      // the few rows are not taken for the whole list
      expect(await kelly.repo("quoteLines").all()).toHaveLength(3);
      // and a list just read answers without a new read
      filters.length = 0;
      expect(await kelly.repo("quoteLines").all({ quote_id: "Q-1" })).toHaveLength(2);
      expect(filters).toEqual([]);
    });

    it("no filter for a choice, an empty value, spaces at the end or a column without index", () => {
      expect(indexFilter("parts", { status: "to_fill" })).toBeNull();
      expect(indexFilter("parts", { quote_id: null })).toBeNull();
      expect(indexFilter("parts", { quote_id: "" })).toBeNull();
      expect(indexFilter("parts", { quote_id: "Q-1 " })).toBeNull();
      expect(indexFilter("suppliers", { city: "Wien" })).toBeNull();
      expect(indexFilter("parts", { status: "to_fill", quote_id: "Q-1" })).toEqual({ quote_id: "Q-1" });
    });

    it("two reads of a list at the same time are one", async () => {
      const { client } = await setup();
      const driver = new SharePointDriver(client);
      const [a, b] = await Promise.all([driver.getAll("parts"), driver.getAll("parts")]);
      expect(client.calls.read).toBe(1);
      expect(a).toEqual(b);
    });

    it("a failed read is not kept", async () => {
      const { client } = await setup();
      const driver = new SharePointDriver(client);
      client.hook = () => {
        throw new Error("offline");
      };
      await expect(driver.getAll("parts")).rejects.toThrow("offline");
      client.hook = undefined;
      expect(await driver.getAll("parts")).toEqual([]);
    });

    it("a row saved while the list is being read is there for the next read", async () => {
      const { client } = await setup();
      const driver = new SharePointDriver(client);
      const read = client.read.bind(client);
      let release = () => {};
      const gate = new Promise<void>((r) => (release = r));
      let first = true;
      client.read = async (list, where) => {
        const items = await read(list, where);
        if (!where && first) {
          first = false;
          await gate; // the answer is on its way while the row is saved
        }
        return items;
      };
      const slow = driver.getAll("suppliers");
      await driver.put("suppliers", { id: "S-1", version: 1, supplier_no: "1", name: "One" });
      expect(await driver.getAll("suppliers")).toHaveLength(1);
      release();
      expect(await slow).toHaveLength(0);
      expect(await driver.getAll("suppliers")).toHaveLength(1);
    });

    it("reference lists are kept 5 minutes, other lists 10 seconds; the check for double values is fresh", async () => {
      const { client, tom } = await setup();
      let now = 0;
      const driver = new SharePointDriver(client, { clock: () => now });
      await driver.getAll("suppliers");
      await driver.getAll("quoteLines");
      await tom.repo("suppliers").create({ supplier_no: "1", name: "One" });
      await tom.repo("quoteLines").create(line("Q-1", 1));
      now = 11_000;
      expect(await driver.getAll("quoteLines")).toHaveLength(1);
      expect(await driver.getAll("suppliers")).toHaveLength(0);
      expect(await driver.getAll("suppliers", { fresh: true })).toHaveLength(1);
      now = 11_000 + 5 * 60_000 + 1;
      const reads = client.calls.read;
      await driver.getAll("suppliers");
      expect(client.calls.read).toBe(reads + 1);
    });
  });
});

describe("the app on SharePoint lists", () => {
  it("seed data, Export for SAP with the file in SAP_Files, SAP number, master list", async () => {
    const seed = sampleSeed();
    const client = new MemoryListClient();
    const ds = createSharePointDataService(client, ctx());
    expect(await ensureSeeded(ds, async () => structuredClone(seed))).toBe("seeded");
    expect(await client.read("SAP_Suppliers")).toHaveLength(3552);
    const [p] = await readyParts(ds, "P50");
    const r = await exportForSap(ds, {
      system: "P50",
      partIds: [p!.id],
      user: "kelly@x.invalid",
      can: all,
      now: new Date(),
    });
    expect((await sentFile(ds, r.parts[0]!)).bytes.length).toBeGreaterThan(5_000);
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
