import { expect, test } from "./sample-data";

test("dashboard: KPI tiles, weeks / months, table view, links", async ({ page }) => {
  await page.goto("/#/dashboard");
  const kpis = page.getByTestId("dash-kpis");
  await expect(kpis).toContainText("Open parts", { timeout: 30_000 });
  await expect(kpis).toContainText(/Open parts\s*9/);
  await expect(kpis).toContainText(/Waiting for SAP\s*1/); // only parts that are in a text file
  await expect(page.getByTestId("dash-status")).toContainText("To fill");
  const chart = page.getByTestId("dash-periods");
  await expect(chart.locator("text.chart-axis", { hasText: /^W\d\d$/ })).toHaveCount(8);
  await page.getByRole("radio", { name: "Months" }).check({ force: true });
  await expect(chart.locator("text.chart-axis", { hasText: /^\d{4}-\d\d$/ })).toHaveCount(12);
  await chart.getByRole("button", { name: "Show table" }).click();
  await expect(chart.locator("tbody tr")).toHaveCount(12);
  await chart.getByRole("button", { name: "Show chart" }).click();
  await expect(chart.locator("svg")).toBeVisible();
  await expect(page.getByTestId("dash-suppliers")).toContainText("RS components");
  await expect(page.getByTestId("dash-waiting").locator("tbody tr")).toHaveCount(9);
  // parts are named by description, never by their internal id
  await expect(page.getByTestId("dash-waiting")).not.toContainText("SP-2026");
  await page.getByTestId("dash-waiting").getByRole("link").first().click();
  await expect(page).toHaveURL(/#\/parts\/SP-2026-\d+/);
});
