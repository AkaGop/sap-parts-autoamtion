import type { Page } from "@playwright/test";
import { test } from "./sample-data";
import { resolve } from "node:path";

const OUT = resolve(import.meta.dirname, "../test-results/screenshots/M6.1");
const setup = async (page: Page, theme: string, height = 900) => {
  await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
  await page.setViewportSize({ width: 1440, height });
};

for (const theme of ["light", "dark"]) {
  test(`M6.1 dashboard (${theme})`, async ({ page }) => {
    await setup(page, theme, 1700);
    await page.goto("/#/dashboard");
    await page.getByTestId("dash-periods").waitFor({ timeout: 30_000 });
    const n = theme === "light" ? 1 : 2;
    await page.screenshot({ path: `${OUT}/0${n}-dashboard-${theme}.png`, animations: "disabled" });
    if (theme === "light") {
      const box = (await page.getByTestId("dash-periods").locator("svg").boundingBox())!;
      await page.mouse.move(box.x + box.width * 0.93, box.y + box.height * 0.5);
      await page.getByTestId("dash-periods").locator(".chart-tip").waitFor();
      await page
        .getByTestId("dash-periods")
        .screenshot({ path: `${OUT}/03-chart-tooltip.png`, animations: "disabled" });
    }
  });
}
