import {
  applyPartQuery,
  cleanQuery,
  DEFAULT_COLUMNS,
  DEFAULT_QUERY,
  isMine,
  parseViews,
  statusCounts,
  upsertView,
  type PartQuery,
} from "../../src/domain/part-list";
import { DEMO_PARTS } from "../../src/seed/demo-parts";

const parts = DEMO_PARTS.map((p, i) => ({
  ...p,
  id: `SP-2026-${String(i + 1).padStart(5, "0")}`,
  created_by: i % 2 ? "kelly.thomas@example.invalid" : "local.admin@example.invalid",
  modified_at: `2026-11-${String(10 + i).padStart(2, "0")}T10:00:00Z`,
})) as unknown as (Record<string, unknown> & { id: string })[];
const q = (over: Partial<PartQuery> = {}): PartQuery => ({ ...DEFAULT_QUERY, ...over });
const ids = (rows: { id: string }[]) => rows.map((r) => r.id);

describe("parts list query", () => {
  it("default: all parts, newest change first", () => {
    const r = applyPartQuery(parts, q(), "x");
    expect(r).toHaveLength(16);
    expect(r[0]!.id).toBe("SP-2026-00016");
  });

  it("status tab + counts per tab follow the other filters", () => {
    expect(applyPartQuery(parts, q({ status: "to_fill" }), "x")).toHaveLength(5);
    expect(statusCounts(parts, q(), "x")).toEqual({
      all: 16,
      to_fill: 5,
      ready_for_check: 3,
      ready_for_sap: 3,
      in_handover: 1,
      created: 3,
      cancelled: 1,
    });
    const c = statusCounts(parts, q({ sapSystem: "C48" }), "x");
    expect(c.all).toBe(1);
    expect(c.ready_for_sap).toBe(1);
  });

  it("search: every word somewhere, any order and case; looks in id, part no., SAP no.", () => {
    expect(ids(applyPartQuery(parts, q({ search: "sensor M12" }), "x"))).toEqual(["SP-2026-00001"]);
    expect(applyPartQuery(parts, q({ search: "162-674" }), "x")).toHaveLength(2);
    expect(ids(applyPartQuery(parts, q({ search: "6022811" }), "x"))).toEqual(["SP-2026-00013"]);
    expect(ids(applyPartQuery(parts, q({ search: "sp-2026-00003" }), "x"))).toEqual(["SP-2026-00003"]);
    expect(applyPartQuery(parts, q({ search: "   " }), "x")).toHaveLength(16);
    expect(applyPartQuery(parts, q({ search: "nothing like this" }), "x")).toHaveLength(0);
  });

  it("filters: material group, mine (created or submitted by me)", () => {
    expect(
      applyPartQuery(parts, q({ materialGroup: "3607" }), "x").every((p) => p.material_group === "3607"),
    ).toBe(true);
    const mine = applyPartQuery(parts, q({ mine: true }), "KELLY.thomas@example.invalid");
    expect(mine.length).toBeGreaterThan(8); // created every 2nd + submitted many
    expect(mine.every((p) => isMine(p, "kelly.thomas@example.invalid"))).toBe(true);
    expect(isMine(parts[0]!, "")).toBe(false);
  });

  it("sort: numbers numeric, empty values last in both directions, status in workflow order", () => {
    const asc = applyPartQuery(parts, q({ sort: { field: "price", dir: "asc" } }), "x").map((p) => p.price);
    const desc = applyPartQuery(parts, q({ sort: { field: "price", dir: "desc" } }), "x").map((p) => p.price);
    const filled = asc.filter((v) => v !== undefined && v !== null) as number[];
    expect(filled).toEqual([...filled].sort((a, b) => a - b));
    expect(asc.at(-1) ?? null).toBeNull(); // the cancelled part has no price
    expect(desc.at(-1) ?? null).toBeNull();
    const st = applyPartQuery(parts, q({ sort: { field: "status", dir: "asc" } }), "x").map((p) => p.status);
    expect(st[0]).toBe("to_fill");
    expect(st.at(-1)).toBe("cancelled");
    const sap = applyPartQuery(parts, q({ sort: { field: "sap_matnr", dir: "asc" } }), "x").map(
      (p) => p.sap_matnr,
    );
    expect(sap.slice(0, 3)).toEqual(["6022790", "6022811", "6022812"]);
  });
});

describe("saved views", () => {
  it("cleans stored queries: unknown values fall back to defaults", () => {
    expect(cleanQuery(null)).toEqual(DEFAULT_QUERY);
    expect(
      cleanQuery({
        status: "nope",
        search: 5,
        sapSystem: "X99",
        materialGroup: "abc",
        mine: "yes",
        sort: { field: "hack", dir: "up" },
        columns: ["desc_en", "evil", "desc_en"],
      }),
    ).toEqual({ ...DEFAULT_QUERY, columns: ["desc_en"] });
    expect(cleanQuery({ columns: [] }).columns).toEqual(DEFAULT_COLUMNS);
  });

  it("parses stored views safely (broken JSON, duplicates, limits)", () => {
    expect(parseViews("{broken")).toEqual([]);
    expect(parseViews('{"a":1}')).toEqual([]);
    expect(parseViews(null)).toEqual([]);
    const v = parseViews(JSON.stringify([{ name: " Mine " }, { name: "mine" }, { name: "" }, { x: 1 }]));
    expect(v.map((x) => x.name)).toEqual(["Mine"]);
  });

  it("adds, replaces by name (any case), refuses empty / too many", () => {
    let views = upsertView([], "Ready", q({ status: "ready_for_sap" })) as ReturnType<typeof parseViews>;
    views = upsertView(views, "ready", q({ status: "created" })) as typeof views;
    expect(views).toHaveLength(1);
    expect(views[0]!.query.status).toBe("created");
    expect(upsertView(views, "  ", q())).toMatch(/name/);
    const many = Array.from({ length: 30 }, (_, i) => ({ name: `V${i}`, query: q() }));
    expect(upsertView(many, "new", q())).toMatch(/30/);
    expect(Array.isArray(upsertView(many, "v3", q()))).toBe(true); // replacing is allowed
  });
});
