import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { en } from "../src/i18n/en";

const ready = (page: Page) => page.locator("table.profile-grid").first().waitFor({ timeout: 30_000 });

test("edit an SAP value, save, and it survives a reload", async ({ page }) => {
  await page.goto("/#/settings/sapProfile");
  await ready(page);
  await page.getByLabel("storage_type", { exact: true }).fill("e20");
  await page.getByLabel(`${en["profile.colNote"]} storage_type`).fill("Org. levels - E20 confirmed");
  await page.getByRole("button", { name: en["common.save"] }).click();
  await expect(page.getByText("SAP profile saved (1 change(s))")).toBeVisible();
  await page.reload();
  await ready(page);
  await expect(page.getByLabel("storage_type", { exact: true })).toHaveValue("E20");
  await expect(page.getByRole("checkbox", { name: /Only values to check \(3\)/ })).toBeVisible();
});

test("a required SAP value cannot be emptied", async ({ page }) => {
  await page.goto("/#/settings/sapProfile");
  await ready(page);
  await page.getByLabel("mrp_controller", { exact: true }).fill("");
  await expect(page.getByText(/SAP needs this value/)).toBeVisible();
  await expect(page.getByRole("button", { name: en["common.save"] })).toBeDisabled();
});

test("search and the check! filter narrow the list", async ({ page }) => {
  await page.goto("/#/settings/sapProfile");
  await ready(page);
  await page.getByRole("checkbox", { name: /Only values to check/ }).check();
  await expect(page.locator("tr[data-key]")).toHaveCount(4);
  await page.getByRole("checkbox", { name: /Only values to check/ }).uncheck();
  await page.getByRole("searchbox").fill("valuation");
  await expect(page.locator('tr[data-key="valuation_category"]')).toBeVisible();
  await expect(page.locator('tr[data-key="plant"]')).toHaveCount(0);
});

for (const theme of ["dark", "light"]) {
  test(`SAP profile has no serious accessibility issues (${theme})`, async ({ page }) => {
    await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
    await page.goto("/#/settings/sapProfile");
    await ready(page);
    const r = await new AxeBuilder({ page }).analyze();
    const bad = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(bad.map((v) => `${v.id} ${v.nodes[0]?.target}`)).toEqual([]);
  });
}
