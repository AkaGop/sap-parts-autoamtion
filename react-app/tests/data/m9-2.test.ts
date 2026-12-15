/**
 * M9.2 Excel workflow (decision 85): file name supplier + quote no. + date, smaller menu, Reference data in Settings.
 */
import { describe, expect, it } from "vitest";
import { fileSafe, supplierShort, toFillFileName } from "../../src/domain/to-fill";
import { menuViews, parseHash, referenceHref } from "../../src/shell/routes";

const day = new Date(2026, 11, 11, 15, 30);
const stepan = { id: "Q1", supplier_name: "Stepan GmbH", quote_no: "16621-1" };

describe("M9.2 To-fill file name", () => {
  it("one quote: To_fill_<Supplier>_<Quote no>_<date>.xlsx", () => {
    expect(toFillFileName(day, [{ quote_id: "Q1" }, { quote_id: "Q1" }], [stepan])).toBe(
      "To_fill_Stepan_16621-1_2026-12-11.xlsx",
    );
  });
  it("several quotes of one supplier", () => {
    const q2 = { id: "Q2", supplier_name: "Stepan GmbH & Co. KG", quote_no: "17000" };
    expect(toFillFileName(day, [{ quote_id: "Q1" }, { quote_id: "Q2" }], [stepan, q2])).toBe(
      "To_fill_Stepan_2_quotes_2026-12-11.xlsx",
    );
  });
  it("mixed suppliers or parts typed by hand: number of parts", () => {
    const q3 = { id: "Q3", supplier_name: "SCHMID Group", quote_no: "A-1" };
    expect(toFillFileName(day, [{ quote_id: "Q1" }, { quote_id: "Q3" }], [stepan, q3])).toBe(
      "To_fill_2_parts_2026-12-11.xlsx",
    );
    expect(toFillFileName(day, [{ quote_id: "Q1" }, { quote_id: null }], [stepan])).toBe(
      "To_fill_2_parts_2026-12-11.xlsx",
    );
  });
  it("no quote number: supplier and date", () => {
    expect(toFillFileName(day, [{ quote_id: "Q1" }], [{ ...stepan, quote_no: null }])).toBe(
      "To_fill_Stepan_2026-12-11.xlsx",
    );
  });
  it("characters Windows refuses are removed, long names are cut", () => {
    expect(fileSafe('AB/12:3*?"<>|x')).toBe("AB_12_3_x");
    expect(fileSafe("x".repeat(50)).length).toBe(30);
    expect(supplierShort("RS components Ltd.")).toBe("RS_components");
    const odd = { id: "Q4", supplier_name: "Hirata Corporation", quote_no: "Q/2026:07" };
    expect(toFillFileName(day, [{ quote_id: "Q4" }], [odd])).toBe("To_fill_Hirata_Q_2026_07_2026-12-11.xlsx");
  });
});

describe("M9.2 menu and Reference data", () => {
  it("Excel workflow: Dashboard, Quotes, Parts, Settings; app form: SAP hand-over and Master list too", () => {
    expect(menuViews(true).map((v) => v.key)).toEqual([
      "dashboard",
      "quotes",
      "parts",
      "sap-monitor",
      "settings",
    ]);
    expect(menuViews(false).map((v) => v.key)).toEqual([
      "dashboard",
      "quotes",
      "parts",
      "sap",
      "master-list",
      "settings",
    ]);
  });
  it("Reference data is a tab of Settings: #/settings/reference/<list>, old links go there", () => {
    expect(parseHash("#/settings/reference/classes")).toMatchObject({
      view: { key: "settings" },
      sub: "reference",
      sub2: "classes",
    });
    expect(referenceHref("toolLines")).toBe("#/settings/reference/toolLines");
    expect(referenceHref()).toBe("#/settings/reference");
    expect(parseHash("#/reference/classes")).toMatchObject({ view: { key: "reference" }, sub: "classes" });
  });
});
