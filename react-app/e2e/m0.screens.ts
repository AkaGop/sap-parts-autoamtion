import { test } from "@playwright/test";
import { resolve } from "node:path";
import { VIEWS } from "../src/shell/routes";

const OUT = resolve(import.meta.dirname, "../../docs/screenshots/M0.2");

for (const theme of ["dark", "light", "copper", "hc"] as const) {
  test(`M0.2 shell (${theme})`, async ({ page }) => {
    await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
    await page.goto("/#/dashboard");
    await page.getByRole("heading", { level: 1 }).waitFor();
    await page.screenshot({ path: `${OUT}/01-shell-${theme}.png`, animations: "disabled" });
  });
}

test("M0.2 pages, user menu, collapsed menu", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("sap.theme", "dark"));
  let n = 2;
  for (const v of VIEWS.filter((x) => x.inMenu)) {
    await page.goto(`/#/${v.key}`);
    await page.getByRole("heading", { level: 1 }).waitFor();
    await page.screenshot({
      path: `${OUT}/${String(n++).padStart(2, "0")}-page-${v.key}.png`,
      animations: "disabled",
    });
  }
  await page.getByRole("button", { name: /user menu/i }).click();
  await page.screenshot({
    path: `${OUT}/${String(n++).padStart(2, "0")}-user-menu.png`,
    animations: "disabled",
  });
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /collapse the menu/i }).click();
  await page.screenshot({
    path: `${OUT}/${String(n++).padStart(2, "0")}-menu-collapsed.png`,
    animations: "disabled",
  });
});
