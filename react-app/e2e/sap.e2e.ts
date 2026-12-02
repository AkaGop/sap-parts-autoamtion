import { expect, test } from "@playwright/test";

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
