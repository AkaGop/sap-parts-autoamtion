/** M15.2 business figures (decision 122): time per part, suppliers, number of parts, prices - on fixed records. */
import { describe, expect, it } from "vitest";
import {
  median,
  monthsOf,
  partStats,
  priceComparison,
  statYears,
  supplierStats,
  timePerPart,
  waitingTooLong,
  type StatLine,
  type StatPart,
  type StatQuote,
} from "../../src/domain/analytics";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { ensureSeeded } from "../../src/seed/load-seed";
import { readWorkbook } from "../../src/services/excel-read";
import { createLocalDataService } from "../../src/services/service-factory";
import { exportStats, loadStatData } from "../../src/services/stats-service";
import { SAMPLE_PARTS } from "../sample/sample-parts";
import { sampleSeed } from "../sample/sample-db";

const today = new Date(2026, 11, 23, 12);
const day = (m: number, d: number, y = 2026) => new Date(y, m - 1, d, 10).toISOString();
const y2026 = { year: 2026, system: null };
const every = { year: null, system: null };

const quotes: StatQuote[] = [
  { id: "Q1", supplier_name: "Stepan GmbH", quote_date: "2026-11-02", created_at: day(11, 3) },
  { id: "Q2", supplier_name: "STEPAN GMBH ", created_at: day(12, 1) },
  { id: "Q3", supplier_name: "Hirata", quote_date: "2025-05-10", created_at: day(5, 10, 2025) },
  { id: "Q4", supplier_name: "", created_at: day(12, 1) },
];
const part = (id: string, p: Partial<StatPart>): StatPart => ({
  id,
  status: "created",
  sap_system: "P50",
  quote_id: "Q1",
  created_at: day(11, 4),
  submitted_at: day(11, 10),
  sap_created_at: day(11, 12),
  part_category: "New part",
  manufacturer_name: "Festo",
  use_for: "DSM; ECP",
  ...p,
});
const parts: StatPart[] = [
  part("A", {}),
  part("B", {
    created_at: day(11, 5),
    sap_created_at: day(12, 3),
    use_for: "dsm",
    part_category: "Consumable",
  }),
  part("C", { sap_system: "C48", quote_id: null, manufacturer_name: "festo", use_for: "N/A" }),
  part("D", { status: "cancelled" }),
  part("E", { status: "to_fill", created_at: day(12, 10), submitted_at: null, sap_created_at: null }),
  part("F", { status: "to_fill", created_at: day(12, 20), submitted_at: null, sap_created_at: null }),
  part("G", {
    quote_id: "Q3",
    created_at: day(6, 1, 2025),
    submitted_at: null,
    sap_created_at: day(6, 11, 2025),
  }),
];
const runs = [
  { part_ids: ["A"], exported_at: day(11, 9) }, // refused by SAP, sent again
  { part_ids: ["A", "B"], exported_at: day(11, 11) },
  { part_ids: null, exported_at: day(11, 11) },
  { part_ids: ["B"], exported_at: null },
];

describe("time per part", () => {
  it("median: the middle, or between the two in the middle", () => {
    expect([median([]), median([3, 1, 2]), median([4, 1])]).toEqual([null, 2, 2.5]);
  });

  it("days in each step, counted from the last time the part was sent", () => {
    const { all, months } = timePerPart(parts, quotes, runs, { year: 2026, system: "P50" }, today);
    // A: 1 / 6 / 1 / 1 days, B: 2 / 5 / 1 / 22 days
    expect(all).toEqual({
      parts: 2,
      total: 19.5,
      steps: { pick: 1.5, fill: 5.5, send: 1, sap: 11.5 },
      slowest: "sap",
    });
    expect(months).toHaveLength(12);
    expect(months[10]).toMatchObject({ month: "2026-11", parts: 1, total: 9, slowest: "fill" });
    expect(months[0]).toMatchObject({ month: "2026-01", parts: 0, total: null, slowest: null });
  });

  it("without a quote, or with times that run backwards, only what is known counts", () => {
    const only = (p: Partial<StatPart>) => timePerPart([part("X", p)], quotes, [], every, today).all;
    expect(only({ quote_id: null })).toMatchObject({
      total: 8,
      steps: { pick: null, fill: 6, send: null, sap: null },
    });
    expect(only({ submitted_at: null, sap_created_at: day(11, 6) })).toMatchObject({
      total: 3,
      slowest: "pick",
    });
    expect(only({ created_at: "x", submitted_at: null, sap_created_at: "" }).parts).toBe(0);
  });

  it("waiting too long is more than 5 days in the same step", () => {
    expect(waitingTooLong(parts, every, today).map((w) => [w.id, w.days])).toEqual([["E", 13]]);
    expect(waitingTooLong(parts, { year: null, system: "C48" }, today)).toEqual([]);
  });
});

describe("suppliers", () => {
  const lines: StatLine[] = [
    { quote_id: "Q1", net_price_eur: 10.5, qty: 2, unit_price: 10.5 },
    { quote_id: "Q2", net_price_eur: 5, qty: null, unit_price: 5 },
    { quote_id: "Q2", net_price_eur: null, unit_price: 900 },
    { quote_id: "Q2", net_price_eur: null, unit_price: null },
    { quote_id: "Q3", net_price_eur: 1000, qty: 1 },
    { quote_id: "gone", net_price_eur: 1 },
  ];
  it("one supplier however it is written; cancelled parts do not count; new = first seen this year", () => {
    const s = supplierStats(parts, quotes, lines, y2026, today);
    expect(s.rows).toEqual([
      { supplier: "Stepan GmbH", quotes: 2, parts: 4, share: 80, value: 26, since: "2026-11", isNew: true },
      { supplier: "festo", quotes: 0, parts: 1, share: 20, value: 0, since: "2026-11", isNew: true },
    ]);
    expect(s.withoutRate).toBe(1);
    expect(s.months[10]).toEqual({ month: "2026-11", quotes: 1, parts: 3, value: 21 });
    expect(s.months[11]).toEqual({ month: "2026-12", quotes: 1, parts: 2, value: 5 });
  });

  it("all years: the last 12 months as trend, everything in the table", () => {
    const s = supplierStats(parts, quotes, lines, every, today);
    expect(s.rows.map((r) => [r.supplier, r.value, r.isNew])).toEqual([
      ["Stepan GmbH", 26, false],
      ["Hirata", 1000, false],
      ["festo", 0, false],
    ]);
    expect(s.months.map((m) => m.month)).toEqual(monthsOf(null, today));
    expect(monthsOf(null, new Date(2026, 1, 28))).toEqual(expect.arrayContaining(["2025-03", "2026-02"]));
    expect(statYears(parts, quotes)).toEqual([2026, 2025]);
  });
});

describe("number of parts", () => {
  it("per month, year, line, type and manufacturer; only parts created in SAP", () => {
    const s = partStats([...parts, part("H", { part_category: null })], y2026, today);
    expect(s.total).toBe(4);
    expect(s.months.filter((m) => m.count)).toEqual([
      { month: "2026-11", count: 3 },
      { month: "2026-12", count: 1 },
    ]);
    expect(s.years).toEqual([
      { year: 2026, count: 4 },
      { year: 2025, count: 1 },
    ]);
    expect(s.lines).toEqual([
      { name: "DSM", count: 3 },
      { name: "ECP", count: 2 },
    ]);
    expect(s.types).toEqual([
      { name: "New part", count: 2 },
      { name: "", count: 1 },
      { name: "Consumable", count: 1 },
    ]);
    expect(s.manufacturers).toEqual([{ name: "Festo", count: 4 }]);
    expect(partStats(parts, { year: 2026, system: "C48" }, today).total).toBe(1);
  });
});

describe("prices", () => {
  it("the same part number from several offers: lowest, highest, latest and the change of one supplier", () => {
    const line = (quote_id: string, mfr_part_no: string, net_price_eur: number | null): StatLine => ({
      quote_id,
      mfr_part_no,
      net_price_eur,
      description: "Valve",
    });
    const rows = priceComparison(quotes, [
      line("Q1", "VUVG-10", 20),
      line("Q2", "vuvg-10", 25),
      line("Q3", "VUVG-10", 10),
      line("Q1", "ONCE-1", 5),
      line("Q1", "A2", 1),
      line("Q2", "A2", 2),
      line("Q1", "FREE-1", 0),
      line("Q2", "FREE-1", null),
      line("gone", "ONCE-1", 9),
    ]);
    expect(rows).toEqual([
      {
        mfr_part_no: "vuvg-10",
        description: "Valve",
        offers: 3,
        suppliers: 2,
        lowest: 10,
        lowestBy: "Hirata",
        highest: 25,
        highestBy: "STEPAN GMBH",
        spread: 150,
        latest: 25,
        latestAt: "2026-12-01",
        change: 25,
      },
    ]);
  });
});

describe("the Excel", () => {
  it("one sheet per table, logged", async () => {
    const ds = createLocalDataService(new MemoryDriver(), { now: () => today, user: () => "k@x.invalid" });
    await ensureSeeded(ds, async () => sampleSeed());
    expect((await loadStatData(ds)).parts).toHaveLength(SAMPLE_PARTS.length);
    const out = await exportStats(ds, "parts_2026", [
      {
        key: "a",
        title: "Per tool line",
        columns: [{ label: "Line" }, { label: "Parts", kind: "number" }],
        rows: [["DSM", 3]],
      },
      { key: "b", title: "Days: a/b [very long title of a table]", columns: [{ label: "Month" }], rows: [] },
    ]);
    expect(out.fileName).toBe("Statistics_parts_2026.xlsx");
    const wb = await readWorkbook(out.bytes);
    expect(wb["Per tool line"]).toEqual([
      ["Line", "Parts"],
      ["DSM", 3],
    ]);
    expect(Object.keys(wb)[1]).toHaveLength(31);
    const [log] = (await ds.repo("audit").all({ action: "export" })) as { summary?: string | null }[];
    expect(log!.summary).toContain("Statistics_parts_2026.xlsx");
  });
});
