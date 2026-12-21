import { expect, test, type Page } from "@playwright/test";
import { resolve } from "node:path";

const OUT = resolve(import.meta.dirname, "../test-results/screenshots/M6.3");
const setup = async (page: Page, theme: string, width: number, height: number) => {
  await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
  await page.setViewportSize({ width, height });
};

test("M6.3 help, topic of the SAP page (light)", async ({ page }) => {
  await setup(page, "light", 1440, 1000);
  await page.goto("/#/sap-monitor");
  await expect(page.locator("main h1")).toHaveText("SAP Monitor", { timeout: 30_000 });
  await page.getByRole("link", { name: "Help" }).click();
  await expect(page.locator("#help-sap-monitor")).toBeFocused();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/01-help-sap-light.png` });
});

test("M6.3 help search on a phone (dark)", async ({ page }) => {
  await setup(page, "dark", 390, 844);
  await page.goto("/#/help");
  await page.locator("#help-search").fill("german");
  await expect(page.locator("#help-parts")).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: `${OUT}/02-help-search-phone-dark.png` });
});
