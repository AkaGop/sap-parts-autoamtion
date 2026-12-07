import { expect, test } from "@playwright/test";
import { resolve } from "node:path";
import { exportP50, fillResults, openSapTab } from "./sap-results";

test("To export per system; a row opens the MM01 copy view, values and screens are copied", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openSapTab(page, "To export");
  const rows = page.getByTestId("sap-export").locator("tbody tr");
  await expect(rows).toHaveCount(3, { timeout: 30_000 });
  await expect(page.getByTestId("sap-export")).not.toContainText(/SP-\d{4}-/);
  await page.getByRole("radio", { name: "C48 (1)" }).check({ force: true });
  await expect(rows).toHaveCount(1);
  await rows.first().locator("td").nth(2).click(); // anywhere on the row
  const view = page.getByTestId("copy-view");
  await expect(view.locator("table[data-screen]").first()).toHaveAttribute("data-screen", "initial");
  await expect(view.getByRole("heading", { name: "1. Initial screen" })).toBeVisible();
  await expect(page.locator("main")).not.toContainText(/SP-\d{4}-/);
  const mfr = view.locator('table[data-screen="purchasing"] tr[data-key="mfr_part_no"]');
  const value = (await mfr.locator(".copy-value").textContent())!;
  await mfr.getByRole("button", { name: "Copy Mfr Part Number" }).click();
  await expect(page.getByText("Mfr Part Number copied")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(value);
  const po = view.locator('table[data-screen="poText"] tr[data-key="po_en"]');
  await po.getByRole("button").click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("\n");
  // checkboxes are shown, not copied
  await expect(view.locator('tr[data-key="batch_managed"]').getByRole("button")).toHaveCount(0);
  // Copy all of one screen: label <tab> value per line
  await view.getByRole("button", { name: /Copy all values of \d+\. Purchasing$/ }).click();
  const all = await page.evaluate(() => navigator.clipboard.readText());
  expect(all).toContain(`Mfr Part Number\t${value}`);
});

test("SAP number typed in the copy view: the part is created and shows its number", async ({ page }) => {
  await openSapTab(page, "To export");
  const rows = page.getByTestId("sap-export").locator("tbody tr");
  await expect(rows).toHaveCount(3, { timeout: 30_000 });
  const name = (await rows.first().locator(".row-title").textContent())!;
  await rows.first().locator(".row-title").click();
  const bar = page.getByTestId("sap-number-bar");
  await bar.locator("#sap-matnr").fill("12ab");
  await bar.getByRole("button", { name: "Save" }).click();
  await expect(bar.getByRole("alert")).toContainText("not an SAP material number");
  await bar.locator("#sap-matnr").fill("6023301");
  await bar.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("sap-done")).toContainText("Already created - SAP 6023301");
  await expect(page.getByTestId("copy-view")).toHaveCount(0);
  await openSapTab(page, "Done");
  await expect(page.getByTestId("sap-done")).toContainText(name);
  await expect(page.getByTestId("sap-done")).toContainText("6023301");
});

test("Export for SAP: one file per system, the parts wait for their SAP number", async ({ page }) => {
  await openSapTab(page, "To export");
  await expect(page.getByTestId("sap-export").locator("tbody tr")).toHaveCount(3, { timeout: 30_000 });
  await page.getByRole("button", { name: "Export for SAP" }).click();
  const dlg = page.getByRole("dialog", { name: "Export for SAP" });
  await dlg.locator("#ex-system").selectOption("P50");
  await expect(dlg.getByTestId("export-parts").locator("li")).toHaveCount(2);
  await expect(dlg.getByTestId("export-parts")).not.toContainText(/SP-\d{4}-/);
  await expect(dlg.getByTestId("export-file-name")).toContainText(
    /SP_input_\d{4}-\d{2}-\d{2}_\d{4}_P50\.xlsx/,
  );
  const download = page.waitForEvent("download");
  await dlg.getByRole("button", { name: "Export 2 part(s)" }).click();
  const fileName = (await download).suggestedFilename();
  expect(fileName).toMatch(/^SP_input_\d{4}-\d{2}-\d{2}_\d{4}_P50\.xlsx$/);
  // the page moves to the Waiting tab; the rows say when, by whom and in which file
  const waiting = page.getByTestId("sap-waiting");
  await expect(waiting.getByRole("button", { name: fileName })).toHaveCount(2);
  await expect(page.getByTestId("result-drop")).toBeVisible();
  await expect(page.locator("main")).not.toContainText(/HO-\d{4}-/);
  await expect(page.getByRole("tab", { name: /^To export \(1\)/ })).toBeVisible();
});

test("SAP results: drop the filled file, one created and one back to To export", async ({ page }) => {
  const file = await fillResults(await exportP50(page), {
    2: { matnr: "6023101", status: "OK" },
    3: { status: "ERROR", message: "Material group not allowed" },
  });
  await page.locator("#result-file").setInputFiles(file);
  const dlg = page.getByRole("dialog", { name: /SAP results from/ });
  const rows = dlg.getByTestId("import-preview").locator("tbody tr");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toHaveAttribute("data-outcome", "created");
  await expect(rows.nth(1)).toHaveAttribute("data-outcome", "failed");
  await dlg.getByRole("button", { name: "Take 2 result(s)" }).click();
  await expect(page.getByText("1 part(s) created, 1 not created")).toBeVisible();
  await page.getByRole("tab", { name: /^Done/ }).click();
  await expect(page.getByTestId("sap-done")).toContainText("6023101");
  await page.getByRole("tab", { name: /^To export/ }).click();
  await expect(page.getByTestId("sap-export")).toContainText("Last SAP try: Material group not allowed");
});

test("SAP results: a wrong file is refused, the number can be typed on the row", async ({ page }) => {
  await exportP50(page);
  await page
    .locator("#result-file")
    .setInputFiles(resolve(import.meta.dirname, "../../samples/reference/Tool_lines.xlsx"));
  const dlg = page.getByRole("dialog", { name: /SAP results from/ });
  await expect(dlg.getByTestId("import-problem")).toContainText("not an SP_input file");
  await dlg.getByRole("button", { name: "Close", exact: true }).last().click(); // it only informs: one Close button
  const waiting = page.getByTestId("sap-waiting").locator("tbody tr");
  const before = await waiting.count();
  await waiting.first().getByRole("button", { name: "Enter SAP number" }).click();
  const enter = page.getByRole("dialog", { name: /SAP number for/ });
  await enter.locator("#sap-matnr").fill("6023201");
  await enter.getByRole("button", { name: "Save - part is created" }).click();
  await expect(page.getByText(/created in SAP as 6023201/)).toBeVisible();
  await expect(waiting).toHaveCount(before - 1);
});
