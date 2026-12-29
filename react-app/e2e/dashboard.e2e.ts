import { expect, test } from "./sample-data";

test("business figures: filters, charts and the Excel of each tab", async ({ page }) => {
  await page.goto("/#/dashboard");
  await page.getByRole("tab", { name: "Number of parts" }).click();
  await expect(page).toHaveURL(/#\/dashboard\/parts/);
  const filters = page.getByTestId("stats-filters");
  await filters.getByLabel("Year").selectOption("");
  await filters.getByLabel("Parts").selectOption("tests");
  await expect(page.getByTestId("stats-parts-types")).toContainText("Spare part");
  await expect(page.getByTestId("stats-parts-months")).toBeVisible();
  for (const [tab, file] of [
    ["Number of parts", "parts"],
    ["All parts and costs", "list"],
    ["Time per part", "time"],
    ["Suppliers", "suppliers"],
    ["Prices", "prices"],
  ] as const) {
    await page.getByRole("tab", { name: tab }).click();
    await expect(page).toHaveURL(new RegExp(`/${file}$`));
    await expect(filters.getByLabel("Year")).toHaveValue(""); // the choice stays
    const download = page.waitForEvent("download");
    await filters.getByRole("button", { name: "Tables to Excel" }).click();
    expect((await download).suggestedFilename()).toBe(`Statistics_${file}_all.xlsx`);
  }
  await expect(page.locator("main")).not.toContainText(/SP-\d{4}-|Q-\d{4}-|HO-\d{4}-/);
});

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
