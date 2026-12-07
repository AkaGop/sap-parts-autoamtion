/** M8.2 Create in SAP (decision 77): the button and script download, the dialog, waiting parts, results preview. */
import { test, type Page } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { openSapTab } from "./sap-results";

const OUT = resolve(import.meta.dirname, "../../docs/screenshots/M8.2");
const setup = async (page: Page, theme: string, height = 900) => {
  await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
  await page.setViewportSize({ width: 1440, height });
};
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `${OUT}/${name}.png`, animations: "disabled" });

test("M8.2 Create in SAP: dialog, waiting parts and the script's results", async ({ page }) => {
  test.setTimeout(120_000);
  await setup(page, "light", 760);
  await openSapTab(page, "To export");
  await page.getByTestId("sap-export").waitFor({ timeout: 30_000 });
  await shot(page, "01-to-export-create-in-sap");

  await page.getByRole("button", { name: "Create in SAP" }).click();
  const dlg = page.getByRole("dialog", { name: "Create in SAP" });
  await dlg.locator("#ex-system").selectOption("P50");
  await dlg.getByTestId("create-system-note").waitFor();
  await shot(page, "02-create-dialog-p50");

  const download = page.waitForEvent("download");
  await dlg.getByRole("button", { name: /^Create \d part\(s\) in SAP$/ }).click();
  const path = join(tmpdir(), `m8-2-request-${Date.now()}.txt`);
  await (await download).saveAs(path);
  await page.getByTestId("sap-waiting").waitFor();
  await page.addStyleTag({ content: ".toast { display: none !important; }" });
  await page.mouse.move(0, 0);
  await shot(page, "03-waiting-request-file");

  const ids = readFileSync(path, "utf8")
    .split("\r\n")
    .filter((l) => l.startsWith("part\t"))
    .map((l) => l.split("\t")[1]!);
  const results = [
    "SAP-PARTS-RESULTS\t1",
    "App ID\tDescription EN (max 40)\tMfr Part Number\tSAP Material No\tMain record\tVal. type NEW\tVal. type UNV\tStatus\tMessage\tProcessed at",
    `${ids[0]}\t\t\t6021767\tOK\tOK\tOK\tOK\tPO text EN in SAP: OK\t2026-12-07 10:02`,
    `${ids[1]}\t\t\t\t\t\t\tDUPLICATE\tAlready in SAP: 6012345 (same Mfr Part Number)\t2026-12-07 10:03`,
  ].join("\r\n");
  const resultsPath = join(tmpdir(), "SAP_results_2026-12-07_1003_P50.txt");
  writeFileSync(resultsPath, results + "\r\n", "utf8");
  await page.locator("#result-file").setInputFiles(resultsPath);
  await page.getByTestId("import-preview").waitFor();
  await shot(page, "04-results-preview");
});

test("M8.2 Create in SAP dialog (dark)", async ({ page }) => {
  await setup(page, "dark", 760);
  await openSapTab(page, "To export");
  await page.getByRole("button", { name: "Create in SAP" }).click();
  await page.getByRole("dialog", { name: "Create in SAP" }).locator("#ex-system").selectOption("C48");
  await page.getByTestId("create-system-note").waitFor();
  await shot(page, "05-create-dialog-c48-dark");
});
