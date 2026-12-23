/** Values for SAP (copy view): the way out when the SAP script cannot run. */
import { expect, test } from "./sample-data";

test("SAP Monitor, a waiting part: Values for SAP opens the MM01 values; values and screens are copied", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/#/sap-monitor/waiting");
  await page.getByTestId("monitor-others").locator(".monitor-row").click({ timeout: 30_000 });
  await page.getByTestId("monitor-detail").getByRole("link", { name: "Values for SAP" }).click();
  const view = page.getByTestId("copy-view");
  await expect(view.locator("table[data-screen]").first()).toHaveAttribute("data-screen", "initial");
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
  await page.goto("/#/sap/SP-2026-00009");
  const bar = page.getByTestId("sap-number-bar");
  await bar.locator("#sap-matnr").fill("12ab", { timeout: 30_000 });
  await bar.getByRole("button", { name: "Save" }).click();
  await expect(bar.getByRole("alert")).toContainText("not an SAP material number");
  await bar.locator("#sap-matnr").fill("6023301");
  await bar.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("sap-done")).toContainText("Already created - SAP 6023301");
  await expect(page.getByTestId("copy-view")).toHaveCount(0);
  await page.goto("/#/sap-monitor");
  await expect(page.getByTestId("monitor-others")).toHaveCount(0);
});

test("without the right there is no script and no new text file", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sap.actAs", "requester@example.invalid"));
  await page.goto("/#/sap-monitor");
  await expect(page.getByTestId("monitor-others")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("get-script")).toHaveCount(0);
  await expect(page.getByTestId("new-text-file")).toHaveCount(0);
});
