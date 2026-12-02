import { expect, test, type Page } from "@playwright/test";
import { resolve } from "node:path";

const OUT = resolve(import.meta.dirname, "../../docs/screenshots/M6.2");
const setup = async (page: Page, theme: string, height = 900) => {
  await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
  await page.setViewportSize({ width: 1440, height });
};

test("M6.2 data could not be loaded (light)", async ({ page }) => {
  await setup(page, "light", 520);
  await page.goto("/#/dashboard");
  await expect(page.getByTestId("dash-kpis")).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => {
    const getAll = IDBObjectStore.prototype.getAll;
    IDBObjectStore.prototype.getAll = function (this: IDBObjectStore, ...a: Parameters<typeof getAll>) {
      if (this.name === "masterList") throw new Error("SharePoint did not answer (503 Service Unavailable)");
      return getAll.apply(this, a);
    };
  });
  await page.getByRole("link", { name: "Master list" }).click();
  await expect(page.getByRole("alert")).toContainText("could not be loaded");
  await page.screenshot({ path: `${OUT}/01-load-failed-light.png` });
});

test("M6.2 keyboard: skip link and focus ring (dark)", async ({ page }) => {
  await setup(page, "dark", 520);
  await page.goto("/#/dashboard");
  await expect(page.getByTestId("dash-kpis")).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("Tab");
  await page.screenshot({ path: `${OUT}/02-skip-link-dark.png` });
  await page.keyboard.press("Enter");
  for (let i = 0; i < 3; i++) await page.keyboard.press("Tab");
  await page.waitForTimeout(400); // skip link slides away
  await page.screenshot({ path: `${OUT}/03-focus-ring-dark.png` });
});

test("M6.2 dashboard in high contrast", async ({ page }) => {
  await setup(page, "hc", 900);
  await page.goto("/#/dashboard");
  await expect(page.getByTestId("dash-kpis")).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: `${OUT}/04-dashboard-high-contrast.png` });
});
