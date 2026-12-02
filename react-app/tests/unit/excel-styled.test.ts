import ExcelJS from "exceljs";
import { buildStyledWorkbook, RED_HEADER, SPIKE_HEADERS, YELLOW } from "../../src/spikes/excel-styled";

describe("exceljs spike - styled workbook", () => {
  it("round-trips headers, fills, dropdown and comment", async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await buildStyledWorkbook());
    const ws = wb.getWorksheet("Parts")!;
    expect(ws.getRow(1).values).toEqual([undefined, ...SPIKE_HEADERS]);
    const headerFill = ws.getCell("A1").fill as ExcelJS.FillPattern;
    expect(headerFill.fgColor?.argb).toBe(RED_HEADER);
    const yellow = ws.getCell("B2").fill as ExcelJS.FillPattern;
    expect(yellow.fgColor?.argb).toBe(YELLOW);
    expect(ws.getCell("C2").dataValidation?.type).toBe("list");
    expect(ws.getCell("C2").dataValidation?.formulae?.[0]).toContain("3608");
    expect(JSON.stringify(ws.getCell("B2").note)).toContain("please check");
  });
});
