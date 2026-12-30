/** M15.2 business figures (decision 122): time per part, suppliers, number of parts, prices - on fixed records. */
import { describe, expect, it } from "vitest";
import {
  firstTry,
  median,
  monthsOf,
  priceComparison,
  timePerPart,
  type StatLine,
  type StatPart,
  type StatQuote,
} from "../../src/domain/analytics";
import {
  hasLine,
  partsFor,
  perLine,
  periodsOf,
  perPeriodSum,
  quoteValues,
  supplierRows,
  yearsOf,
  type DashFilter,
} from "../../src/domain/dash-figures";
import { groupParts, listParts, withCreated } from "../../src/domain/list-stats";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { ensureSeeded } from "../../src/seed/load-seed";
import { readWorkbook } from "../../src/services/excel-read";
import { createLocalDataService } from "../../src/services/service-factory";
import { exportStats, loadStatData } from "../../src/services/stats-service";
import { SAMPLE_PARTS } from "../sample/sample-parts";
import { sampleSeed } from "../sample/sample-db";

const today = new Date(2026, 11, 23, 12);
const day = (m: number, d: number, y = 2026) => new Date(y, m - 1, d, 10).toISOString();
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

  it("accepted by SAP at the first try: the first answer counts, a failed later step does not", () => {
    const answer = (part_id: string, outcome: string, partial = false) => ({ part_id, outcome, partial });
    const sent = [
      // not in order: the older run comes second
      {
        exported_at: day(11, 12),
        sap_system: "P50",
        result_rows: [answer("A", "created"), answer("B", "created")],
      },
      {
        exported_at: day(11, 9),
        sap_system: "P50",
        result_rows: [answer("A", "failed"), answer("C", "created", true)],
      },
      { exported_at: day(11, 9, 2025), sap_system: "P50", result_rows: [answer("D", "duplicate")] },
      { exported_at: day(11, 10), sap_system: "C48", result_rows: [answer("E", "created")] },
      { exported_at: day(11, 13), sap_system: "P50", result_rows: null },
    ];
    expect(firstTry(sent, every)).toEqual({ ok: 2, count: 5 });
    expect(firstTry(sent, { year: 2026, system: "P50" })).toEqual({ ok: 1, count: 3 });
    expect(firstTry([], every)).toEqual({ ok: 0, count: 0 });
  });
});

/** The same records as the dashboard counts them: no master list yet, so only what the app created. */
const counted = listParts(withCreated([], [...parts, part("H", { sap_system: "C48" })], ""), {
  rates: new Map(),
  suppliers: new Map(),
}).parts;
const of = (f: Partial<DashFilter>) => partsFor(counted, { year: null, tests: false, ...f });

describe("suppliers", () => {
  const lines: StatLine[] = [
    { quote_id: "Q1", net_price_eur: 10.5, qty: 2, unit_price: 10.5 },
    { quote_id: "Q2", net_price_eur: 5, qty: null, unit_price: 5 },
    { quote_id: "Q2", net_price_eur: null, unit_price: 900 },
    { quote_id: "Q2", net_price_eur: null, unit_price: null },
    { quote_id: "Q3", net_price_eur: 1000, qty: 1 },
    { quote_id: "gone", net_price_eur: 1 },
  ];
  const rows = (year: number | null) => {
    const q = quoteValues(quotes, lines, year);
    const all = supplierRows(of({ year }), q.quotes, { parts: of({}), quotes });
    return {
      ...q,
      rows: all.map((r) => [r.name, r.quotes, r.parts, r.quoted, r.since]),
    };
  };

  it("one supplier however it is written, parts and quotes together, and when it was first seen", () => {
    const s = rows(2026);
    expect(s.rows).toEqual([
      ["Festo", 0, 2, 0, "2025-06"],
      ["Stepan GmbH", 2, 0, 26, "2026-11"],
      ["", 1, 0, 0, "2026-12"],
    ]);
    expect(s.withoutRate).toBe(1);
  });

  it("all years: the old quotes too", () => {
    expect(rows(null).rows.map((r) => [r[0], r[3]])).toEqual([
      ["Festo", 0],
      ["Stepan GmbH", 26],
      ["Hirata", 1000],
      ["", 0],
    ]);
  });

  it("quotes per period: the months of a year, or every year", () => {
    const q = quoteValues(quotes, lines, null).quotes;
    const dates = q.map((x) => x.date);
    expect(periodsOf(dates, null)).toEqual(["2025", "2026"]);
    expect(perPeriodSum(q, ["2025", "2026"])).toEqual([1000, 26]);
    const months = periodsOf(dates, 2026);
    expect(months).toHaveLength(12);
    expect(perPeriodSum(q, months).slice(10)).toEqual([21, 5]);
    expect(periodsOf([], null)).toEqual([]);
    expect(perPeriodSum(q, [])).toEqual([]);
    expect(monthsOf(null, new Date(2026, 1, 28))).toEqual(expect.arrayContaining(["2025-03", "2026-02"]));
    expect(yearsOf([...dates, ""])).toEqual([2026, 2025]);
  });
});

describe("number of parts", () => {
  it("only parts created in SAP; C48 only when asked for", () => {
    expect(of({}).map((p) => p.id)).toEqual(["A", "B", "G"]);
    expect(of({ year: 2026 }).map((p) => p.id)).toEqual(["A", "B"]);
    expect(of({ year: 2026, tests: true }).map((p) => p.id)).toEqual(["A", "B", "C", "H"]);
  });

  it("per line, type and manufacturer", () => {
    const mine = of({ year: 2026, tests: true });
    expect(perLine(mine)).toEqual([
      { name: "DSM", parts: 3, cost: 0 },
      { name: "ECP", parts: 2, cost: 0 },
    ]);
    expect(mine.filter((p) => hasLine(p, "ECP")).map((p) => p.id)).toEqual(["A", "H"]);
    const count = (by: "type" | "manufacturer") => groupParts(mine, by).map((g) => [g.name, g.parts]);
    expect(count("type")).toEqual([
      ["Spare part", 3],
      ["Consumable", 1],
    ]);
    expect(count("manufacturer")).toEqual([["Festo", 4]]);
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
        saving: 15,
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
