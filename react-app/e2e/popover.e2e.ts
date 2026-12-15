/** M9.6 small things everywhere: pop-up boxes close like usual ones, the chosen tab is visible. */
import { expect, test, type Page } from "@playwright/test";

const open = (page: Page) => page.locator("details[open]");
const button = (page: Page, name: string) => page.locator("summary", { hasText: name });

async function parts(page: Page) {
  await page.setViewportSize({ width: 1195, height: 800 });
  await page.goto("/#/parts");
  await page.getByTestId("parts-count").waitFor({ timeout: 30_000 });
}

test("Filters: choose a system, click elsewhere - the box closes, the filter stays on", async ({ page }) => {
  await parts(page);
  await button(page, "Filters").click();
  await open(page).getByRole("combobox", { name: "SAP system" }).selectOption("C48");
  await expect(open(page)).toHaveCount(1); // a second filter can be chosen
  await page.getByTestId("parts-count").click();
  await expect(open(page)).toHaveCount(0);
  await expect(button(page, "Filters (1)")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(button(page, "Filters (1)")).toHaveCount(0);
});

test("pop-up boxes: Escape gives the focus back, one open at a time, Tab out closes", async ({ page }) => {
  await parts(page);
  await button(page, "Filters").click();
  await page.keyboard.press("Escape");
  await expect(open(page)).toHaveCount(0);
  await expect(button(page, "Filters")).toBeFocused();
  await button(page, "Filters").click();
  await button(page, "Columns").click();
  await expect(open(page)).toHaveCount(1);
  await expect(open(page)).toContainText("Columns");
  await page.keyboard.press("Escape");
  await button(page, "Filters").click();
  for (let i = 0; i < 4; i++) await page.keyboard.press("Tab");
  await expect(open(page)).toHaveCount(0);
});

test("Columns: one choice per line, inside the window; Save this view closes the box", async ({ page }) => {
  await parts(page);
  await button(page, "Columns").click();
  const tops = await page
    .locator("details[open] fieldset label")
    .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(tops.length);
  const box = (await page.locator("details[open] .col-list").boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(800);
  await page.locator("details[open] .views-box").getByRole("button").last().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(open(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(button(page, "Columns")).toBeFocused();
});

test("More on a part closes with a click elsewhere", async ({ page }) => {
  await parts(page);
  const id = await page.locator("table.parts-grid tbody tr[data-row]").first().getAttribute("data-row");
  await page.goto(`/#/parts/${id}`);
  await button(page, "More").click();
  await expect(page.getByRole("button", { name: "Duplicate part" })).toBeVisible();
  await page.locator("h1").click();
  await expect(open(page)).toHaveCount(0);
});

for (const tab of ["roles", "users", "audit", "data", "sap-profile"])
  test(`Settings: the chosen tab is visible in the tab row (${tab})`, async ({ page }) => {
    await page.setViewportSize({ width: 1195, height: 800 });
    await page.goto(`/#/settings/${tab}`);
    const active = page.locator(".tab-bar").first().locator(".tab-btn.active");
    await expect(active).toBeInViewport({ ratio: 0.99, timeout: 30_000 });
  });
