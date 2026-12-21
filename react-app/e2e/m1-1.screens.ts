import { test } from "@playwright/test";
import { resolve } from "node:path";

const OUT = resolve(import.meta.dirname, "../test-results/screenshots/M1.1");
const GROUPS = ["workflow", "checks", "texts", "masterList", "export"];

for (const [i, g] of GROUPS.entries()) {
  test(`M1.1 settings ${g}`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("sap.theme", "dark"));
    await page.goto(`/#/settings/${g}`);
    await page.locator(".setting-row").first().waitFor({ timeout: 30_000 });
    await page.screenshot({
      path: `${OUT}/0${i + 1}-settings-${g}.png`,
      fullPage: true,
      animations: "disabled",
    });
  });
}

test("M1.1 unsaved change with a validation error (light)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("sap.theme", "light"));
  await page.goto("/#/settings/checks");
  await page.locator(".setting-row").first().waitFor({ timeout: 30_000 });
  await page.getByLabel("Allowed material groups").fill("3608-3601");
  await page.getByRole("switch", { name: /Supplier must be/ }).click();
  await page.screenshot({
    path: `${OUT}/06-unsaved-invalid-light.png`,
    fullPage: true,
    animations: "disabled",
  });
});
