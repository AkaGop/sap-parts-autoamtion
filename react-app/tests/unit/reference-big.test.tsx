// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { SupplierIndex } from "../../src/domain/supplier-match";
import { visibleRange } from "../../src/ui/virtual";
import { ROW_H } from "../../src/pages/reference/RefTab";
import { renderApp, SMALL_SEED } from "../helpers/render-app";

const N = 5000;
const suppliers = Array.from({ length: N }, (_, i) => ({
  supplier_no: String(400000 + i),
  name: `SUPPLIER ${String(i).padStart(4, "0")} ${i % 7 === 0 ? "OMRON" : "TECH"} GMBH`,
  search_term: `SUP${i}`,
  country: i % 2 ? "AT" : "JP",
  postal_code: null,
  city: "CITY",
  por: null,
}));

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
});

describe("big reference lists (5,000 suppliers)", () => {
  it("visible range: overscan, clamped at both ends", () => {
    expect(visibleRange(0, 560, 40, 5000)).toEqual({ first: 0, last: 22, top: 0, bottom: (5000 - 22) * 40 });
    const mid = visibleRange(40_000, 560, 40, 5000);
    expect(mid.first).toBe(992);
    expect(mid.last).toBe(1022);
    expect(visibleRange(1e9, 560, 40, 10)).toMatchObject({ first: 10, last: 10, bottom: 0 });
    expect(visibleRange(0, 560, 40, 0)).toEqual({ first: 0, last: 0, top: 0, bottom: 0 });
  });

  it("draws only the rows in view, scrolls, and searches all 5,000", async () => {
    window.location.hash = "#/reference/suppliers";
    const { container } = renderApp({ ...SMALL_SEED, entities: { ...SMALL_SEED.entities, suppliers } });
    await screen.findByText("5000 of 5000", {}, { timeout: 10_000 });
    const rows = () => container.querySelectorAll("table.ref-grid tbody tr[data-row]");
    expect(rows().length).toBeLessThan(40);
    expect(rows()[0]?.getAttribute("data-row")).toContain("SUPPLIER 0000");

    const wrap = container.querySelector(".table-wrap")!;
    wrap.scrollTop = 2000 * ROW_H;
    fireEvent.scroll(wrap);
    await waitFor(() => expect(rows()[0]?.getAttribute("data-row")).toContain("SUPPLIER 19"));
    expect(rows().length).toBeLessThan(40);

    fireEvent.change(screen.getByRole("searchbox", { name: "Search Suppliers" }), {
      target: { value: "OMRON" },
    });
    await screen.findByText(`${Math.ceil(N / 7)} of 5000`);
    expect(rows().length).toBeLessThan(40);
  }, 30_000);

  it("supplier search over 5,000 rows is fast enough to run on every key press", () => {
    let t0 = performance.now();
    const index = new SupplierIndex(suppliers);
    const build = performance.now() - t0;
    t0 = performance.now();
    for (let i = 0; i < 50; i++) index.find(`Supplier ${i} tech`, "AT");
    const per = (performance.now() - t0) / 50;
    expect(build).toBeLessThan(500);
    expect(per).toBeLessThan(50);
    expect(index.best(["OMRON"]).match).toBeNull(); // many OMRON suppliers -> no automatic choice
  });
});
