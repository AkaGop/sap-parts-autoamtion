import { expect, test } from "@playwright/test";
import { resolve } from "node:path";
import { exportP50, fillResults } from "./sap-results";

test("Ready-for-SAP queue per system and the MM01 copy view copies values", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/#/sap");
  const rows = page.getByTestId("sap-queue").locator("tbody tr");
  await expect(rows).toHaveCount(3, { timeout: 30_000 });
  await page.getByRole("tab", { name: "C48 (1)" }).click();
  await expect(rows).toHaveCount(1);
  await rows.first().getByRole("link", { name: "Copy view" }).click();
  const view = page.getByTestId("copy-view");
  await expect(view.locator("table[data-screen]").first()).toHaveAttribute("data-screen", "initial");
  await expect(view.getByRole("heading", { name: "1. Initial screen" })).toBeVisible();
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
});

test("Export for SAP: one file per system, parts move to the hand-over", async ({ page }) => {
  await page.goto("/#/sap");
  const rows = page.getByTestId("sap-queue").locator("tbody tr");
  await expect(rows).toHaveCount(3, { timeout: 30_000 });
  await page.getByRole("button", { name: "Export for SAP" }).click();
  const dlg = page.getByRole("dialog", { name: "Export for SAP" });
  await dlg.locator("#ex-system").selectOption("P50");
  await expect(dlg.getByTestId("export-parts").locator("li")).toHaveCount(2);
  await expect(dlg.getByTestId("export-file-name")).toContainText(/SP_input_\d{4}-\d{2}-\d{2}_P50\.xlsx/);
  const download = page.waitForEvent("download");
  await dlg.getByRole("button", { name: "Export 2 part(s)" }).click();
  expect((await download).suggestedFilename()).toMatch(/^SP_input_\d{4}-\d{2}-\d{2}_P50\.xlsx$/);
  await expect(page.getByRole("heading", { name: /^HO-\d{4}-\d{5}$/ })).toBeVisible();
  const preview = page.getByTestId("handover-preview").locator("tbody tr");
  await expect(preview).toHaveCount(2);
  await expect(preview.first().locator("td").nth(1)).toHaveText("Y");
  await page.getByRole("link", { name: "Ready-for-SAP queue" }).click();
  await expect(rows).toHaveCount(1);
  await expect(page.getByTestId("handovers").locator("tbody tr")).toHaveCount(1);
});

test("SAP results: import the filled file, one created and one back to Ready for SAP", async ({ page }) => {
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
  const parts = page.getByTestId("handover-parts").locator("tbody tr");
  await expect(parts.nth(0)).toContainText("Created");
  await expect(parts.nth(0)).toContainText("6023101");
  await expect(parts.nth(1)).toContainText("Ready for SAP");
  await expect(page.getByTestId("handover-fields")).toContainText("1 created, 1 not created, complete");
});

test("SAP results: a wrong file is refused, the number can be typed by hand", async ({ page }) => {
  await exportP50(page);
  await page
    .locator("#result-file")
    .setInputFiles(resolve(import.meta.dirname, "../../samples/reference/Tool_lines.xlsx"));
  const dlg = page.getByRole("dialog", { name: /SAP results from/ });
  await expect(dlg.getByTestId("import-problem")).toContainText("not an SP_input file");
  await dlg.getByRole("button", { name: "Close", exact: true }).last().click(); // it only informs: one Close button
  const first = page.getByTestId("handover-parts").locator("tbody tr").first();
  await first.getByRole("button", { name: "Enter SAP number" }).click();
  const enter = page.getByRole("dialog", { name: /SAP number for/ });
  await enter.locator("#sap-matnr").fill("12ab");
  await enter.getByRole("button", { name: "Save - part is created" }).click();
  await expect(enter.getByRole("alert")).toContainText("not an SAP material number");
  await enter.locator("#sap-matnr").fill("6023201");
  await enter.getByRole("button", { name: "Save - part is created" }).click();
  await expect(first).toContainText("6023201");
  await expect(first.getByRole("button", { name: "Enter SAP number" })).toHaveCount(0);
});
