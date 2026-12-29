import { expect, test } from "./sample-data";

test("business figures: filters, charts and the Excel of each tab", async ({ page }) => {
  await page.goto("/#/dashboard");
  await page.getByRole("tab", { name: "Parts and costs" }).click();
  await expect(page).toHaveURL(/#\/dashboard\/list/);
  const filters = page.getByTestId("stats-filters");
  await filters.getByLabel("Year").selectOption("");
  await filters.getByLabel("Parts").selectOption("tests");
  await expect(page.getByTestId("kpi-main")).toBeVisible();
  await expect(page.getByTestId("stats-added")).toBeVisible();
  for (const [tab, file, question] of [
    ["Stock and delivery", "stock", "Which part can stop a machine?"],
    ["Savings", "savings", "Where can we save money?"],
    ["Speed and data quality", "work", "How well do we work?"],
    ["Suppliers", "suppliers", "Who do we depend on?"],
    ["Parts and costs", "list", "What do we have, and what is it worth?"],
  ] as const) {
    await page.getByRole("tab", { name: tab }).click();
    await expect(page).toHaveURL(new RegExp(`/${file}$`));
    await expect(page.getByRole("heading", { name: question })).toBeVisible();
    await expect(filters.getByLabel("Year")).toHaveValue(""); // the choice stays
    const download = page.waitForEvent("download");
    await filters.getByRole("button", { name: "Tables to Excel" }).click();
    expect((await download).suggestedFilename()).toBe(`Statistics_${file}_all.xlsx`);
  }
  await expect(page.locator("main")).not.toContainText(/SP-\d{4}-|Q-\d{4}-|HO-\d{4}-/);
});

test("today: tiles, what is missing, links", async ({ page }) => {
  await page.goto("/#/dashboard");
  const kpis = page.getByTestId("dash-kpis");
  await expect(kpis).toContainText("To fill", { timeout: 30_000 });
  await expect(kpis).toContainText(/Waiting for SAP\s*1/); // only parts that are in a text file
  await expect(page.getByTestId("dash-missing")).toBeVisible();
  await expect(page.getByTestId("dash-waiting").locator("tbody tr")).toHaveCount(9);
  // parts are named by description, never by their internal id
  await expect(page.getByTestId("dash-waiting")).not.toContainText("SP-2026");
  await page.getByTestId("dash-waiting").getByRole("link").first().click();
  await expect(page).toHaveURL(/#\/parts\/SP-2026-\d+/);
});
