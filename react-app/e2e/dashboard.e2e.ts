import { expect, test } from "./sample-data";

test("business figures: filters, charts and the Excel of each tab", async ({ page }) => {
  await page.goto("/#/dashboard");
  // the radio itself is hidden behind its label
  const view = (name: string) => page.getByRole("radiogroup").getByText(name, { exact: true }).click();
  await view("Management");
  await page.getByRole("tab", { name: "Money" }).click();
  await expect(page).toHaveURL(/#\/dashboard\/money/);
  const filters = page.getByTestId("stats-filters");
  await filters.getByLabel("Year").selectOption("");
  await filters.getByLabel("Parts").selectOption("tests");
  await expect(page.getByTestId("kpi-main")).toBeVisible();
  await expect(page.getByTestId("stats-added")).toBeVisible();
  for (const [who, tab, file, question] of [
    ["Management", "Overview", "summary", "Are we safe, and is our money in the right place?"],
    ["Team", "Risks", "risks", "Which part needs a decision?"],
    ["Team", "Missing parts", "missing", "What did a missing part cost us?"],
    ["Team", "Speed and data quality", "work", "How well do we work?"],
    ["Management", "Suppliers", "suppliers", "Who do we depend on?"],
    ["Management", "Money", "money", "What is it worth, and where can we save?"],
  ] as const) {
    await view(who);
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
