/** M6.1 dashboard figures on fixed data (decision 67). */
import { describe, expect, it } from "vitest";
import {
  isoWeek,
  leadTime,
  missingCount,
  perPeriod,
  quotesToCheck,
  statusCounts,
  topLines,
  topN,
  topSuppliers,
  waiting,
  weekStart,
  type DashPart,
} from "../../src/domain/dashboard";

const today = new Date(2026, 11, 2, 12); // Wednesday 2 Dec 2026, week 49
const iso = (y: number, m: number, d: number, h = 10) => new Date(y, m - 1, d, h).toISOString();
const full = {
  desc_de: "x",
  material_group: "3602",
  class_name: "ECL_B_1",
  mfr_part_no: "A",
  manufacturer_no: "1",
  country_origin: "DE",
  price: 1,
};
const parts: DashPart[] = [
  {
    id: "P1",
    status: "to_fill",
    created_at: iso(2026, 12, 1),
    manufacturer_name: "Omron",
    use_for: "DSM; ECP",
  },
  {
    id: "P2",
    status: "to_fill",
    created_at: iso(2026, 11, 2),
    manufacturer_name: "omron",
    use_for: "N/A",
    ...full,
  },
  {
    id: "P3",
    status: "ready_for_check",
    created_at: iso(2026, 11, 20),
    submitted_at: iso(2026, 11, 25),
    manufacturer_name: "SMC",
    use_for: "DSM",
    ...full,
  },
  {
    id: "P4",
    status: "ready_for_sap",
    created_at: iso(2026, 11, 10),
    submitted_at: iso(2026, 11, 11),
    approved_at: iso(2026, 11, 12),
    manufacturer_name: "Festo",
    use_for: "dsm, HIRATA MAG",
    ...full,
  },
  {
    id: "P5",
    status: "created",
    created_at: iso(2026, 11, 23),
    sap_created_at: iso(2026, 11, 30),
    quote_id: "Q1",
    manufacturer_name: "Omron",
    ...full,
  },
  {
    id: "P6",
    status: "created",
    created_at: iso(2026, 9, 1),
    sap_created_at: iso(2026, 10, 15),
    manufacturer_name: "Siemens",
    ...full,
  },
  { id: "P7", status: "cancelled", created_at: iso(2026, 12, 1), manufacturer_name: "Omron", use_for: "DSM" },
];

describe("dashboard figures", () => {
  it("counts parts per status in workflow order", () => {
    expect(statusCounts(parts)).toEqual([
      { status: "to_fill", count: 2 },
      { status: "ready_for_check", count: 1 },
      { status: "ready_for_sap", count: 1 },
      { status: "in_handover", count: 0 },
      { status: "created", count: 2 },
      { status: "cancelled", count: 1 },
    ]);
  });

  it("weeks start on Monday, ISO week numbers", () => {
    expect(weekStart(today).getDate()).toBe(30);
    expect(isoWeek(new Date(2026, 10, 30))).toBe(49);
    expect(isoWeek(new Date(2027, 0, 1))).toBe(53);
    expect(isoWeek(new Date(2026, 0, 1))).toBe(1);
  });

  it("new parts and created in SAP per week and per month (cancelled left out)", () => {
    expect(perPeriod(parts, "week", 4, today)).toEqual([
      { label: "W46", start: "2026-11-09", created: 1, sap: 0 },
      { label: "W47", start: "2026-11-16", created: 1, sap: 0 },
      { label: "W48", start: "2026-11-23", created: 1, sap: 0 },
      { label: "W49", start: "2026-11-30", created: 1, sap: 1 },
    ]);
    expect(perPeriod(parts, "month", 4, today)).toEqual([
      { label: "2026-09", start: "2026-09-01", created: 1, sap: 0 },
      { label: "2026-10", start: "2026-10-01", created: 0, sap: 1 },
      { label: "2026-11", start: "2026-11-01", created: 4, sap: 1 },
      { label: "2026-12", start: "2026-12-01", created: 1, sap: 0 },
    ]);
  });

  it("top suppliers and lines, rest folded into Other", () => {
    expect(topSuppliers(parts, 2)).toEqual([
      { name: "Omron", count: 3 },
      { name: "Festo", count: 1 },
      { name: "Other", count: 2 },
    ]);
    expect(topLines(parts)).toEqual([
      { name: "DSM", count: 3 },
      { name: "ECP", count: 1 },
      { name: "HIRATA MAG", count: 1 },
    ]);
    expect(topN(["a", "", " "], 3)).toEqual([{ name: "a", count: 1 }]);
  });

  it("open parts longest waiting first, with missing key fields", () => {
    const w = waiting(parts, today);
    expect(w.map((r) => [r.id, r.days])).toEqual([
      ["P2", 30],
      ["P4", 20],
      ["P3", 7],
      ["P1", 1],
    ]);
    expect(w.find((r) => r.id === "P1")!.missing).toContain("Description DE");
    expect(w.find((r) => r.id === "P4")!.missing).toEqual([]);
    expect(missingCount(parts)).toBe(1);
  });

  it("quote-to-SAP lead time from the quote upload, else the part creation", () => {
    const lt = leadTime(parts, [{ id: "Q1", created_at: iso(2026, 11, 20) }]);
    expect(lt).toMatchObject({ count: 2, median: 27, average: 27, max: 44, fromQuote: 1 });
    expect(lt.buckets.map((b) => b.count)).toEqual([0, 1, 0, 1, 0]);
    expect(leadTime([], [])).toMatchObject({ count: 0, median: null, average: null, max: null });
  });

  it("quotes with lines to check (no part yet) or document checks", () => {
    const rows = quotesToCheck(
      [
        {
          id: "Q1",
          file_name: "a.pdf",
          supplier_name: "Stepan",
          issues: [{ level: "check" }, { level: "note" }],
        },
        { id: "Q2", file_name: "b.pdf" },
        { id: "Q3", file_name: "c.pdf", issues: [] },
      ],
      [
        { quote_id: "Q1", check: "OK" },
        { quote_id: "Q2", check: "CHECK" },
        { quote_id: "Q2", check: "ERROR" },
        { quote_id: "Q2", check: "CHECK", part_id: "SP-1" },
        { quote_id: "Q3", check: "NOTE" },
      ],
    );
    expect(rows).toEqual([
      { id: "Q2", name: "b.pdf", supplier: "", lines: 2, errors: 1, doc: 0 },
      { id: "Q1", name: "a.pdf", supplier: "Stepan", lines: 0, errors: 0, doc: 1 },
    ]);
  });
});

describe("first known time of a part", () => {
  it("uses the earliest workflow date when created_at is a later load time", async () => {
    const { partStart } = await import("../../src/domain/dashboard");
    const p: DashPart = {
      id: "X",
      status: "created",
      created_at: iso(2026, 12, 2),
      submitted_at: iso(2026, 11, 2),
      sap_created_at: iso(2026, 11, 5),
    };
    expect(partStart(p)).toBe(iso(2026, 11, 2));
    expect(leadTime([p], []).median).toBe(3);
  });
});

describe("column chart axis", () => {
  it("uses round ticks", async () => {
    const { niceMax } = await import("../../src/ui/charts");
    expect([0, 3, 5, 9, 17, 41, 230].map(niceMax)).toEqual([4, 4, 8, 20, 20, 80, 400]);
  });
});
