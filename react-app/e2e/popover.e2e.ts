/** M9.6 small things: the More box closes like usual ones, the chosen tab is visible. */
import { expect, test } from "./sample-data";

test("More on a part: Escape gives the focus back, a click elsewhere closes it", async ({ page }) => {
  await page.setViewportSize({ width: 1195, height: 800 });
  await page.goto("/#/parts/SP-2026-00002");
  const open = page.locator("details[open]");
  const more = page.locator("summary", { hasText: "More" });
  await more.click({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Cancel part" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(open).toHaveCount(0);
  await expect(more).toBeFocused();
  await more.click();
  await page.locator("h1").click();
  await expect(open).toHaveCount(0);
});

for (const tab of ["roles", "users", "audit", "data", "sap-profile"])
  test(`Settings: the chosen tab is visible in the tab row (${tab})`, async ({ page }) => {
    await page.setViewportSize({ width: 1195, height: 800 });
    await page.goto(`/#/settings/${tab}`);
    const active = page.locator(".tab-bar").first().locator(".tab-btn.active");
    await expect(active).toBeInViewport({ ratio: 0.99, timeout: 30_000 });
  });
