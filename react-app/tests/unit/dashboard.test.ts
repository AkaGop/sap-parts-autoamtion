/** M6.1 dashboard figures on fixed data (decision 67). */
import { describe, expect, it } from "vitest";
import {
  linesOf,
  missingCount,
  openFigures,
  quotesToCheck,
  waiting,
  type DashPart,
} from "../../src/domain/dashboard";
import { timePerPart } from "../../src/domain/analytics";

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
    status: "ready_for_sap",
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
  it("what is open: parts per step, the ones that wait more than 5 days, and what they still need", () => {
    const f = openFigures(parts, today);
    expect(f).toMatchObject({ toFill: 2, ready: 2, sent: 0, tooLong: 3 });
    expect(f.missing).toHaveLength(7);
    expect(f.missing).toContainEqual({ field: "Description DE", count: 1 });
    expect(f.waiting.map((w) => w.id)).toEqual(["P2", "P4", "P3", "P1"]);
    // a field more parts miss comes first; created and cancelled parts do not count
    const more = openFigures([...parts, { id: "P8", status: "in_handover", ...full, price: null }], today);
    expect([more.sent, more.missing[0]]).toEqual([1, { field: "Price", count: 2 }]);
    expect(openFigures(parts.slice(4), today)).toMatchObject({
      toFill: 0,
      tooLong: 0,
      missing: [],
      waiting: [],
    });
    const many = Array.from({ length: 12 }, (_, i) => ({ ...parts[0]!, id: `M${i}` }));
    expect(openFigures(many, today).waiting).toHaveLength(10);
  });

  it("tool lines of Use for: capitals, separators and N/A", () => {
    expect(["DSM; ECP", "dsm, HIRATA MAG\nDSM/ecp", "N/A", "n/a; DSM", "", null].map(linesOf)).toEqual([
      ["DSM", "ECP"],
      ["DSM", "HIRATA MAG", "ECP"],
      [],
      ["DSM"],
      [],
      [],
    ]);
  });

  it("open parts longest waiting first, with missing key fields", () => {
    const w = waiting(parts, today);
    expect(w.map((r) => [r.id, r.days])).toEqual([
      ["P2", 30],
      ["P4", 21],
      ["P3", 7],
      ["P1", 1],
    ]);
    expect(w.find((r) => r.id === "P1")!.missing).toContain("Description DE");
    expect(w.find((r) => r.id === "P4")!.missing).toEqual([]);
    expect(missingCount(parts)).toBe(1);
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
    expect(timePerPart([p], [], [], { year: null, system: null }, today).all.total).toBe(3);
  });
});

describe("column chart axis", () => {
  it("uses round ticks", async () => {
    const { niceMax } = await import("../../src/ui/charts");
    expect([0, 3, 5, 9, 17, 41, 230].map(niceMax)).toEqual([4, 4, 8, 20, 20, 80, 400]);
  });
});
