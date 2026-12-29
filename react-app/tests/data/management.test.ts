/** The dashboard for management (decision 130): the four figures, their targets, and the values of last month. */
import { describe, expect, it } from "vitest";
import { canCompare } from "../../src/domain/dash-figures";
import { isRisk, listParts, type MasterLike } from "../../src/domain/list-stats";
import {
  byOrder,
  cheapRisks,
  managementKpis,
  stateOf,
  stockPerStep,
  waitPerMachine,
} from "../../src/domain/management";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { keepKpis, kpiHistory, monthBefore, type KpiDay } from "../../src/services/kpi-history-service";
import { createLocalDataService } from "../../src/services/service-factory";
import { loadStatData } from "../../src/services/stats-service";

const row = (id: string, more: Partial<MasterLike>): MasterLike => ({
  id,
  supplier_description: id,
  price: 100,
  currency: "EUR",
  quantity: 1,
  moq: 1,
  lead_time: "20",
  machine_manufacturer: "Works",
  ...more,
});
const list = (rows: MasterLike[], longDays?: number) =>
  listParts(rows, { rates: new Map([["USD", 0.5]]), suppliers: new Map(), longDays }).parts;

const rows = [
  row("fast", { min_stock: 6 }),
  row("slow, on the shelf", { lead_time: "120", min_stock: 1 }),
  row("slow, cheap", { lead_time: "70", moq: 2, currency: "USD" }),
  row("slow, dear", { lead_time: "165", price: 900, moq: null, machine_manufacturer: "STEPAN" }),
  row("slow, no price", { lead_time: "90", price: null, machine_manufacturer: "Stepan" }),
  row("between", { lead_time: "45", min_stock: 3 }),
];

describe("the figures", () => {
  const parts = list(rows);

  it("covered, longest wait, money to close the risks, money in fast parts", () => {
    // 1 of 4 long ones; Stepan; 2 x 50 + 900; 600 of 1,000
    expect(managementKpis(parts)).toEqual({ covered: 25, wait: 165, close: 1000, quick: 60 });
    expect(stockPerStep(parts)).toEqual([0, 600, 300, 0, 100]);
  });

  it("the open risks, cheapest order first, without a price last", () => {
    expect(
      parts
        .filter(isRisk)
        .sort(byOrder)
        .map((p) => p.order),
    ).toEqual([100, 900, null]);
    // a quarter of the money closes one of them
    expect(cheapRisks(parts)).toEqual({ count: 1, cost: 100 });
    expect(cheapRisks([])).toEqual({ count: 0, cost: 0 });
  });

  it("the wait per machine counts what has no minimum stock", () => {
    expect(waitPerMachine(parts).map((m) => [m.name, m.wait, m.parts])).toEqual([
      ["STEPAN", 165, 2],
      ["Works", 70, 1],
    ]);
  });

  it("the setting says what a long delivery is", () => {
    expect(
      list(rows, 90)
        .filter(isRisk)
        .map((p) => p.id),
    ).toEqual(["slow, dear"]);
    expect(list(rows, 30).filter((p) => p.late)).toHaveLength(5);
  });

  it("nothing to say without parts; nobody waits when everything is on the shelf", () => {
    expect(managementKpis([])).toEqual({ covered: null, wait: null, close: null, quick: null });
    expect(managementKpis(list([row("a", { lead_time: "99", min_stock: 1 })]))).toEqual({
      covered: 100,
      wait: 0,
      close: 0,
      quick: 0,
    });
  });

  it("good, watch or act", () => {
    const states = (key: Parameters<typeof stateOf>[0], ...values: (number | null)[]) =>
      values.map((v) => stateOf(key, v, 60));
    expect(states("covered", 95, 94.9, 80, 79.9, null)).toEqual(["good", "watch", "watch", "act", null]);
    expect(states("wait", 60, 61, 90, 91)).toEqual(["good", "watch", "watch", "act"]);
    expect(states("close", 0, 1, 10_001)).toEqual(["good", "watch", "act"]);
    expect(states("quick", 40, 41, 61)).toEqual(["good", "watch", "act"]);
    expect(stateOf("wait", 45, 30)).toBe("watch");
  });

  it("a second supplier is possible when the manufacturer and its number are known, and it is not the supplier", () => {
    const can = (more: Partial<MasterLike>) => canCompare(list([row("x", more)])[0]!);
    const known = { manufacturer: "SMC", mfr_part_no: "VUVG-10", supplier: "111111 Alpha" };
    expect(can(known)).toBe(true);
    expect(can({ ...known, supplier: "SMC Austria GmbH" })).toBe(false);
    expect(can({ ...known, mfr_part_no: " " })).toBe(false);
    expect(can({ ...known, manufacturer: null })).toBe(false);
  });
});

describe("last month", () => {
  const service = () =>
    createLocalDataService(new MemoryDriver(), { now: () => new Date(), user: () => "k@x.invalid" });
  const kept = (day: string, covered: number, longDays = 60): KpiDay => ({
    day,
    longDays,
    values: { covered, wait: 1, close: 2, quick: null },
  });

  it("the first look of a month is kept, the next ones are not", async () => {
    const ds = service();
    for (const day of [kept("2026-11-03", 10), kept("2026-11-20", 20), kept("2026-12-01", 30)])
      await keepKpis(ds, day);
    const history = await kpiHistory(ds);
    expect(history.map((d) => [d.day, d.values.covered])).toEqual([
      ["2026-12-01", 30],
      ["2026-11-03", 10],
    ]);
    expect(monthBefore(history, "2026-12-29", 60)?.day).toBe("2026-11-03");
    expect(monthBefore(history, "2027-02-01", 60)?.day).toBe("2026-12-01");
    // counted with another limit it says nothing
    expect(monthBefore(history, "2026-12-29", 90)).toBeNull();
    expect(monthBefore([], "2026-12-29", 60)).toBeNull();
  });

  it("two people look at the same moment: one of them keeps it, nobody gets an error", async () => {
    const ds = service();
    await keepKpis(ds, kept("2026-11-03", 10));
    await Promise.all([keepKpis(ds, kept("2026-12-01", 20)), keepKpis(ds, kept("2026-12-01", 20))]);
    expect(await kpiHistory(ds)).toHaveLength(2);
  });

  it("who may not write the list keeps nothing, and gets no error", async () => {
    const ds = createLocalDataService(new MemoryDriver(), {
      now: () => new Date(),
      user: () => "k@x.invalid",
      can: () => false,
    });
    await keepKpis(ds, kept("2026-12-01", 20));
    expect(await kpiHistory(ds)).toEqual([]);
  });

  it("the dashboard reads the setting and the kept values", async () => {
    const ds = service();
    await ds.repo("settings").create({ key: "dashboard.longDelivery", value: "90" });
    await keepKpis(ds, kept("2026-11-03", 10, 90));
    const data = await loadStatData(ds);
    expect(data.list.longDays).toBe(90);
    expect(data.history).toHaveLength(1);
  });
});
