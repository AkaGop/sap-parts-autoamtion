import { expect, sendP50, test } from "./sample-data";
import { fillResults } from "./sap-results";

test("created P50 parts appear in the master list; people columns; Export to Excel", async ({ page }) => {
  await page.goto("/#/master-list");
  await expect(page.getByText("The master list is empty")).toBeVisible({ timeout: 30_000 });
  const file = await fillResults(await sendP50(page), {
    2: { matnr: "6023101", status: "OK" },
    3: { matnr: "6023102", status: "OK" },
  });
  await page.goto("/#/sap-monitor");
  await page.locator("#monitor-result-file").setInputFiles(file);
  await page.getByText("Results saved").waitFor();
  await expect(page.getByText("2 part(s) created, 0 not created")).toBeVisible();
  await page.goto("/#/master-list");
  const rows = page.getByTestId("master-list").locator("tbody tr");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("6023101");
  await expect(rows.nth(0)).toContainText("Spare part");
  await page.locator("#ml-search").fill("6023102");
  await expect(rows).toHaveCount(1);
  await rows.first().getByRole("button", { name: "Edit item 2" }).click();
  await page.locator("#ml-comments").fill("Keep dry");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(rows.first()).toContainText("Keep dry");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export to Excel" }).click();
  expect((await download).suggestedFilename()).toMatch(
    /^Spare_Part_Master_List_HTB3_\d{4}-\d{2}-\d{2}_v1\.xlsx$/,
  );
});
