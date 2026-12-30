/**
 * M13.1: the app with 20,000 parts and 2 years of audit log on SharePoint lists (in memory: the time of the network
 * is not in here, so the number of calls is checked as well). Budgets are generous: a slow PC, other tests running.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { firstTry, priceComparison, timePerPart } from "../../src/domain/analytics";
import { missingCount, openFigures, quotesToCheck } from "../../src/domain/dashboard";
import { MemoryListClient, SharePointError } from "../../src/repositories/sharepoint/list-client";
import { toItem } from "../../src/repositories/sharepoint/mapping";
import { SharePointDriver } from "../../src/repositories/sharepoint/sharepoint-driver";
import { partDuplicates } from "../../src/services/duplicate-service";
import { loadPartRules } from "../../src/services/part-rules";
import { listQuotes, quoteLineIndex } from "../../src/services/quote-service";
import {
  listOffers,
  mainCostParts,
  partsFor,
  perLine,
  quoteValues,
  supplierRows,
} from "../../src/domain/dash-figures";
import { groupParts, missingFields } from "../../src/domain/list-stats";
import { loadStatData } from "../../src/services/stats-service";
import { loadMonitor } from "../../src/services/sap-monitor-service";
import { createSharePointDataService } from "../../src/services/service-factory";
import type { DataService } from "../../src/services/data-service";
import { compareWithSap, findTable, readSapList, type CheckPart } from "../../src/domain/sap-check";
import { sampleSeed } from "../sample/sample-db";

const PARTS = 20_000;
const QUOTES = 2_500;
const AUDIT = 100_000;
const DAY = 86_400_000;
const START = Date.UTC(2024, 11, 1);
const system = (i: number) => {
  const at = new Date(START + (i % 700) * DAY).toISOString();
  return {
    created_at: at,
    modified_at: at,
    created_by: "k@x.invalid",
    modified_by: "k@x.invalid",
    version: 1,
  };
};

let client: MemoryListClient;
let ds: DataService;

/** Straight into the lists: saving 100,000 rows one by one is not what is measured. */
function fill(list: string, table: string, rows: Iterable<Record<string, unknown>>) {
  const l = new Map();
  let id = 0;
  for (const row of rows) {
    id++;
    l.set(String(id), { ...toItem(table, row, {}), ID: id, Modified: String(row.modified_at) });
  }
  client.lists.set(list, l);
}

beforeAll(async () => {
  client = new MemoryListClient();
  ds = createSharePointDataService(client, {
    now: () => new Date("2026-12-23T11:00:00Z"),
    user: () => "k@x.invalid",
  });
  const seed = sampleSeed().entities;
  await ds.repo("sapProfiles").bulkCreate(seed.sapProfiles as never);
  for (const e of ["classes", "toolLines", "suppliers", "materialGroups", "glossary"] as const)
    await new SharePointDriver(client).putMany(
      e,
      (seed[e] ?? []).map((r, i) => ({ ...system(i), ...(r as object), id: `${e}-${i}` })) as never,
      { added: true },
    );
  const base = seed.parts as unknown as Record<string, unknown>[];
  const status = [
    "created",
    "created",
    "created",
    "created",
    "to_fill",
    "cancelled",
    "created",
    "in_handover",
  ];
  fill(
    "SAP_Parts",
    "parts",
    Array.from({ length: PARTS }, (_, i) => ({
      ...system(i),
      ...base[i % base.length],
      id: `SP-2025-${String(i + 1).padStart(5, "0")}`,
      desc_en: `${String(base[i % base.length]!.desc_en)} ${i}`,
      mfr_part_no: `MPN-${i}-${(i * 7919) % 9973}`,
      status: status[i % status.length],
      quote_id: `Q-2025-${String((i % QUOTES) + 1).padStart(5, "0")}`,
      sap_matnr: status[i % status.length] === "created" ? String(6_000_000 + i) : null,
      sap_created_at: status[i % status.length] === "created" ? "2026-10-01T08:00:00.000Z" : null,
    })),
  );
  fill(
    "SAP_Quotes",
    "quotes",
    Array.from({ length: QUOTES }, (_, i) => ({
      ...system(i),
      id: `Q-2025-${String(i + 1).padStart(5, "0")}`,
      file_name: `quote-${i}.pdf`,
      status: "read",
      supplier_name: "Festo",
    })),
  );
  fill(
    "SAP_QuoteLines",
    "quoteLines",
    Array.from({ length: PARTS }, (_, i) => ({
      ...system(i),
      id: `ql-${i}`,
      quote_id: `Q-2025-${String((i % QUOTES) + 1).padStart(5, "0")}`,
      line_no: Math.floor(i / QUOTES) + 1,
      mfr_part_no: `MPN-${i}`,
      description: `Part ${i}`,
      check: "OK",
    })),
  );
  fill(
    "SAP_AuditLog",
    "audit",
    Array.from({ length: AUDIT }, (_, i) => ({
      ...system(i),
      id: `a-${i}`,
      at: new Date(START + i * 600_000).toISOString(),
      by: "k@x.invalid",
      entity: "parts",
      record_id: `SP-2025-${String((i % PARTS) + 1).padStart(5, "0")}`,
      action: "update",
      summary: `Changed price ${i}`,
      changes: { price: [i, i + 1] },
    })),
  );
}, 60_000);

async function within<T>(ms: number, run: () => Promise<T> | T): Promise<T> {
  const from = performance.now();
  const out = await run();
  const took = performance.now() - from;
  if (process.env.SCALE_LOG) console.log(`${expect.getState().currentTestName}: ${Math.round(took)} ms`);
  expect(took, "milliseconds").toBeLessThan(ms);
  return out;
}

describe("20,000 parts and 2 years of history", () => {
  it("parts list: parts, quotes and rules", async () => {
    const parts = await within(6_000, async () => {
      const p = await ds.repo("parts").all();
      await Promise.all([listQuotes(ds), loadPartRules(ds, p)]);
      return p;
    });
    expect(parts).toHaveLength(PARTS);
  });

  it("duplicate check of one part", async () => {
    const { duplicates } = await loadPartRules(ds);
    const hits = await within(500, () =>
      partDuplicates(duplicates, "new", {
        mfr_part_no: `MPN-777-${(777 * 7919) % 9973}`,
        manufacturer_no: "",
        desc_en: "Something else",
      }),
    );
    expect(JSON.stringify(hits)).toContain("SP-2025-00778");
  });

  it("dashboard", async () => {
    const f = await within(6_000, async () => {
      const [parts, quotes, lines] = (await Promise.all([
        ds.repo("parts").all(),
        listQuotes(ds),
        ds.repo("quoteLines").all(),
      ])) as never[];
      const today = new Date("2026-12-23T11:00:00Z");
      quotesToCheck(quotes!, lines!);
      missingCount(parts!);
      return { ...openFigures(parts!, today), all: parts as unknown as { status: string }[] };
    });
    const open = f.all.filter((p) => ["to_fill", "ready_for_sap", "in_handover"].includes(p.status));
    expect(f.all).toHaveLength(PARTS);
    expect(f.toFill + f.ready + f.sent).toBe(open.length);
  });

  it("the business figures: all tabs of the dashboard", async () => {
    const d = await within(12_000, () => loadStatData(ds));
    const today = new Date("2026-12-23T11:00:00Z");
    const all = { year: null, system: null };
    const s = await within(3_000, async () => {
      timePerPart(d.parts, d.quotes, d.runs, all, today);
      firstTry(d.runs, all);
      const parts = partsFor(d.list.parts, { year: null, tests: true });
      supplierRows(parts, quoteValues(d.quotes, d.lines, null).quotes, { parts, quotes: d.quotes });
      for (const by of ["supplier", "manufacturer", "machine", "type"] as const) groupParts(parts, by);
      missingFields(parts);
      perLine(parts);
      mainCostParts(parts);
      const offers = listOffers(parts);
      priceComparison([...d.quotes, ...offers.quotes], [...d.lines, ...offers.lines]);
      return parts;
    });
    expect(s.length).toBeGreaterThan(PARTS / 2);
  });

  it("quotes list and SAP Monitor", async () => {
    await within(6_000, () => Promise.all([listQuotes(ds), quoteLineIndex(ds), loadMonitor(ds)]));
  });

  it("audit log: one call for the newest entries, not the whole list", async () => {
    const before = client.calls.read;
    const page = await within(1_000, () => ds.repo("audit").newest(500));
    expect(client.calls.read - before).toBe(1);
    expect(page.items[0]!.summary).toBe(`Changed price ${AUDIT - 1}`);
    const older = await ds.repo("audit").newest(500, page.before);
    expect(older.items[0]!.summary).toBe(`Changed price ${AUDIT - 501}`);
  });
});

describe("a large list is kept up to date with the changes only", () => {
  const T0 = Date.parse("2026-12-23T11:00:00Z");
  function setup() {
    let time = T0;
    const lists = new MemoryListClient();
    lists.now = () => new Date(time);
    const seen: string[] = [];
    lists.hook = (op, list) => void seen.push(`${op} ${list}`);
    const l = new Map();
    for (let i = 1; i <= 1500; i++) {
      const row = { ...system(i), id: `SP-2025-${String(i).padStart(5, "0")}`, desc_en: `Part ${i}` };
      l.set(String(i), {
        ...toItem("parts", row, {}),
        ID: i,
        Modified: new Date(T0 - 3_600_000).toISOString(),
      });
    }
    lists.lists.set("SAP_Parts", l);
    const driver = new SharePointDriver(lists, { clock: () => time });
    const other = new SharePointDriver(lists, { clock: () => time });
    return { lists, seen, driver, other, later: (ms: number) => (time += ms) };
  }
  const name = async (d: SharePointDriver, id: string) =>
    (await d.getAll("parts")).find((r) => r.id === id)?.desc_en;

  it("sees what someone else changed and added, without reading everything", async () => {
    const { seen, driver, other, later } = setup();
    expect(await driver.getAll("parts")).toHaveLength(1500);
    later(60_000);
    const p = (await other.get("parts", "SP-2025-00007"))!;
    await other.put("parts", { ...p, desc_en: "New name", version: 2 });
    await other.put("parts", { ...p, id: "SP-2025-09999", desc_en: "Added", version: 1 });
    seen.length = 0;
    later(60_000);
    expect(await name(driver, "SP-2025-00007")).toBe("New name");
    expect(await name(driver, "SP-2025-09999")).toBe("Added");
    expect(seen).toEqual(["changed SAP_Parts"]);
  });

  it("reads everything again after 15 minutes: rows that someone deleted go", async () => {
    const { seen, driver, other, later } = setup();
    await driver.getAll("parts");
    await other.delete("parts", "SP-2025-00007");
    later(16 * 60_000);
    seen.length = 0;
    expect(await driver.getAll("parts")).toHaveLength(1499);
    expect(seen).toEqual(["read SAP_Parts"]);
  });

  it("reads the whole list when SharePoint cannot search by time, and does not ask again", async () => {
    const { lists, seen, driver, later } = setup();
    lists.hook = (op, list) => {
      seen.push(`${op} ${list}`);
      if (op === "changed") throw new SharePointError("reading", 400, "exceeds the list view threshold");
    };
    await driver.getAll("parts");
    for (let i = 0; i < 2; i++) {
      later(60_000);
      expect(await driver.getAll("parts")).toHaveLength(1500);
    }
    expect(seen.filter((s) => s.startsWith("changed"))).toHaveLength(1);
  });

  it("a row damaged by hand is left out, as in a whole read", async () => {
    const { lists, driver, later } = setup();
    await driver.getAll("parts");
    later(60_000);
    await lists.update("SAP_Parts", "7", { data_json: "{" });
    expect(await driver.getAll("parts")).toHaveLength(1499);
  });
});

it("the check against SAP compares 50,000 materials within seconds", async () => {
  const rows = [
    ["Material", "Plant", "Material Description", "Unrestricted"],
    ...Array.from({ length: 50_000 }, (_, i) => [String(6_000_000 + i), "0230", `Part ${i}`, i % 7]),
  ];
  const parts = (await ds.repo("parts").all()) as unknown as CheckPart[];
  const start = performance.now();
  const { materials } = readSapList(rows, findTable(rows)!, "0230");
  const result = compareWithSap(materials, parts, []);
  expect(performance.now() - start).toBeLessThan(5_000);
  expect(materials).toHaveLength(50_000);
  expect(result.unknown.length).toBeGreaterThan(0);
});
