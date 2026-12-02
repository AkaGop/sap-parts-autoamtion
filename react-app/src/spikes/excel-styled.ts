/**
 * Spike (M0.1): write an Excel file with the features the SP_input_template export needs:
 * coloured headers, a yellow "to check" cell, a dropdown (data validation) and a cell comment.
 */
import ExcelJS from "exceljs";

export const SPIKE_HEADERS = ["Create (Y/N)", "Description EN (max 40)", "Material group (36..)"] as const;
export const RED_HEADER = "FFFFC7CE";
export const YELLOW = "FFFFFF00";

export async function buildStyledWorkbook(): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "SAP Parts Automation";
  const ws = wb.addWorksheet("Parts");
  ws.addRow([...SPIKE_HEADERS]);
  ws.addRow(["Y", "M12 Inductive Sensor", "3606"]);
  ws.getRow(1).eachCell((cell) => {
    cell.font = { bold: true };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: RED_HEADER } };
  });
  const suggestion = ws.getCell("B2");
  suggestion.fill = { type: "pattern", pattern: "solid", fgColor: { argb: YELLOW } };
  suggestion.note = "Suggested text - please check";
  ws.getCell("C2").dataValidation = {
    type: "list",
    allowBlank: false,
    formulae: ['"3601,3602,3603,3604,3605,3606,3607,3608"'],
  };
  ws.columns.forEach((col) => (col.width = 28));
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}
