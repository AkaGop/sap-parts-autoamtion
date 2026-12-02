import { expect, test } from "@playwright/test";
import { resolve } from "node:path";
import ExcelJS from "exceljs";

const STEPAN = resolve(import.meta.dirname, "../tests/fixtures/stepan-16621-1.pdf");

test("app opens with title", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("SAP Parts Automation");
});

test("pdf.js worker reads the Stepan offer in the browser", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.getByTestId("pdf-input").setInputFiles(STEPAN);
  await expect(page.getByTestId("pdf-result")).toContainText("1 page(s)");
  await expect(page.getByTestId("pdf-lines")).toContainText("Offer 16621-1");
  await expect(page.getByTestId("pdf-lines")).toContainText("KQG2L12-02S");
  expect(errors).toEqual([]);
});

test("styled Excel downloads and keeps fill + dropdown", async ({ page }) => {
  await page.goto("/");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download test Excel" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("spike-styled.xlsx");
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile((await download.path())!);
  const ws = wb.getWorksheet("Parts")!;
  expect((ws.getCell("B2").fill as ExcelJS.FillPattern).fgColor?.argb).toBe("FFFFFF00");
  expect(ws.getCell("C2").dataValidation?.type).toBe("list");
  await expect(page.getByTestId("excel-result")).toBeVisible();
});
