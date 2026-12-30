/** M9.13: faults found in the code review of 2026-12-21, each one first shown by a test here. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { ClassSuggester } from "../../src/domain/class-suggest";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { MemoryListClient } from "../../src/repositories/sharepoint/list-client";
import { ensureSeeded } from "../../src/seed/load-seed";
import { buildBackup, restoreBackup } from "../../src/services/backup-service";
import type { DataService } from "../../src/services/data-service";
import { quoteLines, takeQuotes, type ReadFile } from "../../src/services/quote-service";
import { requestFilesFor } from "../../src/services/sap-export-service";
import { takeSapFiles } from "../../src/services/sap-results-service";
import { createLocalDataService, createSharePointDataService } from "../../src/services/service-factory";
import { sampleSeed } from "../sample/sample-db";

const now = new Date(2026, 11, 15, 11, 47);
const user = { user: "kelly@x.invalid", can: () => true, now };
const ctx = { now: () => now, user: () => user.user };
const resultsText = readFileSync(
  resolve(import.meta.dirname, "../fixtures/sap/SAP_results_2026-12-15_1147_C48.txt"),
  "utf8",
);

describe("SAP results", () => {
  const PARTS = [
    ["Support Bar", "320-A272-M04-122"],
    ["Side Guide", "320-A119-M04-118"],
    ["Pipe Collar", "320-A119-M04-128"],
  ];
  let ds: DataService;
  let like: Record<string, unknown>;
  let ids: string[];

  beforeEach(async () => {
    ds = createLocalDataService(new MemoryDriver(), ctx);
    await ensureSeeded(ds, async () => structuredClone(sampleSeed()));
    const set = ["id", "version", "created_at", "created_by", "modified_at", "modified_by"];
    const ready = (await ds.repo("parts").all({ status: "ready_for_sap" } as never))[0]!;
    like = Object.fromEntries(Object.entries(ready).filter(([k]) => !set.includes(k)));
    ids = [];
    for (const [desc_en, mfr_part_no] of PARTS)
      ids.push(
        (await ds.repo("parts").create({ ...like, desc_en, mfr_part_no, sap_system: "P50" } as never)).id,
      );
    expect((await requestFilesFor(ds, ids, user)).files).toHaveLength(1);
  });

  /** a part that has the SAP number of "Side Guide" (6020432) already */
  const taken = (sap_system: string) =>
    ds.repo("parts").create({
      ...like,
      desc_en: "Old Part",
      mfr_part_no: "T-1",
      sap_system,
      status: "created",
      sap_matnr: "6020432",
    } as never);
  const drop = () => {
    const text = resultsText.replace(/SP-2026-000(\d\d)/g, (_, n: string) => ids[Number(n) - 22] ?? "none");
    return takeSapFiles(ds, [{ name: "r.txt", bytes: new TextEncoder().encode(text) }], user);
  };
  const states = async () =>
    Promise.all(ids.map(async (id) => (await ds.repo("parts").get(id))!)).then((ps) =>
      ps.map((p) => [p.status, p.sap_matnr]),
    );

  it("a test part of C48 with the same SAP number does not block a part of P50", async () => {
    await taken("C48");
    const r = await drop();
    expect(r.problems).toEqual([]);
    expect(await states()).toEqual([
      ["created", "6020431"],
      ["created", "6020432"],
      ["created", "6020433"],
    ]);
  });

  it("a number used twice in one SAP system is refused, the other parts of the file are taken", async () => {
    await taken("P50");
    const r = await drop();
    expect(r.created).toEqual([ids[0], ids[2]]);
    expect(r.notTaken).toContainEqual({
      name: "Side Guide",
      note: 'SAP number 6020432 is already used by "Old Part"',
    });
    expect(await states()).toEqual([
      ["created", "6020431"],
      ["in_handover", null],
      ["created", "6020433"],
    ]);
  });

  it("a master list row that could not be written comes with the same file dropped again", async () => {
    await drop();
    const rows = await ds.repo("masterList").all({ part_id: ids[0] } as never);
    expect(rows).toHaveLength(1);
    await ds.repo("masterList").remove(rows[0]!.id, rows[0]!.version);
    await drop();
    expect(await ds.repo("masterList").all({ part_id: ids[0] } as never)).toHaveLength(1);
    await drop();
    expect(await ds.repo("masterList").all({ part_id: ids[0] } as never)).toHaveLength(1);
  });
});

describe("a quote whose lines were not saved", () => {
  const line = (item: string, part: string) => ({
    item,
    supplier_part_no: part,
    manufacturer_part_no: part,
    description: `Washer ${item}`,
    long_text: "",
    qty: 1,
    unit: "PCS",
    unit_price: 5,
    price_per: 1,
    line_value: 5,
    notes: [],
    discount_pct: null,
    moq: null,
    delivery_days: null,
    customer_material_no: "",
    category: "",
    country: "",
    hs_code: "",
  });
  const read = {
    name: "q.pdf",
    kind: "pdf",
    mime: "application/pdf",
    bytes: new Uint8Array([1, 2, 3]),
    quotes: [
      {
        doc: {
          layout: "general",
          supplier: "ACME GmbH",
          doc_no: "Q1",
          currency: "EUR",
          items_total: 10,
          final_amount: 10,
          lines: [line("1", "A1"), line("2", "A2")],
          notes: [],
          discount_pct: null,
          delivery_days: null,
        },
        head: {
          quote_date: "",
          valid_until: "",
          min_order_amount: null,
          payment_terms: "",
          incoterms: "",
          validity_text: "",
          vat_rate: null,
          vat_amount: null,
          inquiry_ref: "",
        },
        areas: [null, null],
      },
    ],
  } as unknown as ReadFile;

  it.each([1, 2])("gets the missing ones when the file is dropped again (line %i failed)", async (failAt) => {
    const client = new MemoryListClient();
    const ds = createSharePointDataService(client, ctx);
    let n = 0;
    client.hook = (op, list) => {
      if (op === "create" && list === "SAP_QuoteLines" && ++n === failAt) throw new Error("network lost");
    };
    await expect(takeQuotes(ds, read, () => true, now)).rejects.toThrow("network lost");
    client.hook = undefined;
    for (let i = 0; i < 2; i++) {
      const r = await takeQuotes(ds, read, () => true, now);
      expect(r).toMatchObject({ again: true });
      expect((await quoteLines(ds, r.quotes[0]!.id)).map((l) => l.pos)).toEqual(["1", "2"]);
    }
    expect(await ds.repo("quotes").count()).toBe(1);
  });
});

describe("backup on SharePoint", () => {
  const setup = async () => {
    const client = new MemoryListClient();
    const ds = createSharePointDataService(client, ctx);
    const q = await ds.repo("quotes").create({
      file_name: "q.pdf",
      kind: "pdf",
      mime: "application/pdf",
      size: 3,
      content: "QUJD",
    } as never);
    await ds.repo("materialGroups").create({ code: "3601", meaning: "Pumps", active: true } as never);
    return { client, ds, q };
  };

  it("has the files, and they are there after a restore", async () => {
    const { ds, q } = await setup();
    const b = await buildBackup(ds, "me", now);
    expect(b.entities.quotes![0]).toMatchObject({ content: "QUJD" });
    await restoreBackup(ds, b);
    expect((await ds.repo("quotes").get(q.id))!.content).toBe("QUJD");
  });

  it("a restore that stops half way does not empty the lists and can be repeated", async () => {
    const { client, ds, q } = await setup();
    const b = await buildBackup(ds, "me", now);
    const extra = await ds
      .repo("materialGroups")
      .create({ code: "3602", meaning: "Later", active: true } as never);
    for (const op of ["update", "remove", "create"]) {
      client.hook = (o) => {
        if (o === op) throw new Error("network lost");
      };
      await expect(restoreBackup(ds, b)).rejects.toThrow("network lost");
      client.hook = undefined;
      const fresh = createSharePointDataService(client, ctx);
      expect((await fresh.repo("quotes").get(q.id))?.content).toBe("QUJD");
      expect(await fresh.repo("materialGroups").count({ code: "3601" } as never)).toBe(1);
    }
    await restoreBackup(ds, b);
    expect(await ds.repo("materialGroups").get(extra.id)).toBeNull();
    expect(await ds.repo("materialGroups").count()).toBe(1);
  });
});

it("a class corrected later is suggested first, also when its SAP number is lower", () => {
  const classes = [
    { class_name: "ECL_B_11111111", keyword: "WASHER" },
    { class_name: "ECL_B_22222222", keyword: "SEAL" },
  ];
  const part = (class_name: string, sap_matnr: string, sap_created_at: string) => ({
    status: "created",
    desc_en: "Resin Washer",
    class_name,
    sap_matnr,
    sap_created_at,
  });
  const parts = [
    part("ECL_B_11111111", "6020431", "2026-12-01T00:00:00.000Z"),
    part("ECL_B_22222222", "5900001", "2026-12-18T00:00:00.000Z"),
  ];
  expect(new ClassSuggester(classes, parts).suggest("Resin Washer")[0]!.keyword).toBe("SEAL");
});
