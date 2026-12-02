/** M6.2 keyboard use: skip link, menu, focus ring, dialogs (focus in, Escape, focus back), chart switch. */
import { expect, test } from "@playwright/test";

test("skip link, menu and focus ring work with the keyboard only", async ({ page }) => {
  await page.goto("/#/dashboard");
  await expect(page.getByTestId("dash-kpis")).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main")).toBeFocused();
  await expect(page).toHaveURL(/#\/dashboard$/);
  await expect(page.getByText(/Unknown page/)).toHaveCount(0);

  const nav = page.getByRole("navigation", { name: "Main menu" });
  await nav.getByRole("link", { name: "Parts" }).focus();
  const ring = await page.evaluate(() => {
    const s = getComputedStyle(document.activeElement!);
    return s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 2 ? "ring" : s.boxShadow;
  });
  expect(ring).not.toBe("none");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/parts$/);
  await expect(page.locator("main h1")).toHaveText("Parts");

  // a link inside the old page that goes away with it: the new page starts at its content
  await page.locator("main a[href^='#/parts/']").first().press("Enter");
  await expect(page.locator("main h1")).not.toHaveText("Parts");
  await expect(page.locator("#main")).toBeFocused();
});

test("dialogs: focus moves in, Escape closes, focus returns to the button", async ({ page }) => {
  await page.goto("/#/master-list");
  await expect(page.locator("main h1")).toBeVisible({ timeout: 30_000 });
  await page.goto("/#/settings/users");
  const add = page.getByRole("button", { name: /Add user/ });
  await add.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  for (let i = 0; i < 12; i++) await page.keyboard.press("Tab");
  expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(add).toBeFocused();
});

test("dashboard chart: Weeks / Months with arrow keys, table with Enter", async ({ page }) => {
  await page.goto("/#/dashboard");
  const weeks = page.getByRole("radio", { name: "Weeks" });
  await weeks.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Months" })).toBeChecked();
  const chart = page.getByTestId("dash-periods");
  await chart.getByRole("button", { name: "Show table" }).focus();
  await page.keyboard.press("Enter");
  await expect(chart.locator("tbody tr")).toHaveCount(12);
});
