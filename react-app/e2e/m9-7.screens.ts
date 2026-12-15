/** M9.7 (decision 90): three steps on Parts, the preview with the P50 note, the saved SAP file, SAP Monitor. */
import { test } from "@playwright/test";
import ExcelJS from "exceljs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fillResults } from "./sap-results";

const OUT = resolve(import.meta.dirname, "../../docs/screenshots/M9.7");

for (const [theme, width] of [
  ["dark", 1195],
  ["dark", 1856],
  ["light", 1440],
] as const)
  test(`M9.7 steps and SAP Monitor (${theme}, ${width} px)`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
    await page.setViewportSize({ width, height: 900 });
    const shot = async (name: string) => {
      await page.addStyleTag({ content: ".toast { display: none !important; }" });
      await page.mouse.move(0, 0);
      await page.screenshot({
        path: `${OUT}/${name}-${theme}-${width}.png`,
        animations: "disabled",
      });
    };
    await page.goto("/#/settings/workflow");
    await page.getByRole("switch", { name: "To-fill Excel" }).click({ timeout: 30_000 });
    await page.getByRole("button", { name: "Save" }).click();
    await page.getByText("Settings saved (1)").waitFor();
    await page.goto("/#/parts");
    await page.getByTestId("to-fill-download").waitFor({ timeout: 30_000 });
    await shot("01-parts-steps");

    const download = page.waitForEvent("download");
    await page.getByTestId("to-fill-download").click();
    const path = join(tmpdir(), `m9-7-${width}-${theme}-${Date.now()}.xlsx`);
    await (await download).saveAs(path);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(path);
    await page.locator("#to-fill-file").setInputFiles(path);
    await page.getByTestId("to-fill-preview").waitFor({ timeout: 30_000 });
    await shot("02-preview");
    await page.getByRole("button", { name: "Cancel" }).click();

    await page.getByRole("button", { name: /^Create SAP file/ }).click();
    const dlg = page.getByRole("dialog", { name: "Create in SAP" });
    await dlg.locator("#ex-system").selectOption("P50");
    const boxes = dlg.getByTestId("export-parts").getByRole("checkbox");
    await boxes.nth(4).waitFor();
    for (const i of [2, 3, 4]) await boxes.nth(i).uncheck();
    await shot("03-create-sap-file");
    const file = page.waitForEvent("download");
    await dlg.getByRole("button", { name: "Create 2 part(s) in SAP" }).click();
    const request = join(tmpdir(), `SAP_request_${Date.now()}_${theme}${width}_P50.txt`);
    await (await file).saveAs(request);
    await page.goto("/#/sap-monitor");
    await page.getByTestId("monitor-list").waitFor();
    await shot("04-monitor-waiting");
    const results = await fillResults(request, {
      2: { matnr: "2490001", status: "OK", message: "NEW was already in SAP, not changed", seconds: "41.5" },
      3: { status: "ERROR", message: "[SP09] Vendor 1234567 is blocked for plant 0230", seconds: "18.2" },
    });
    await page.locator("#monitor-result-file").setInputFiles(results);
    await page.getByTestId("import-preview").waitFor();
    await shot("05-results-preview");
    await page.getByRole("button", { name: "Take 2 result(s)" }).click();
    await page.getByTestId("monitor-reasons").waitFor();
    await shot("06-monitor-failed");
    await page.getByTestId("monitor-runs").scrollIntoViewIfNeeded();
    await shot("08-monitor-list-and-files");
    await page.getByTestId("monitor-created").click();
    await shot("07-monitor-created");
  });
