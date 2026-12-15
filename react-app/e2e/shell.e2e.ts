import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { en } from "../src/i18n/en";
import { MENU } from "../src/shell/routes";

test("app opens on the dashboard", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(en["nav.dashboard"]);
  await expect(page).toHaveTitle(`${en["nav.dashboard"]} - ${en["app.name"]}`);
});

test("every menu entry opens its page", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: en["nav.main"] });
  for (const v of MENU) {
    await nav.getByRole("link", { name: en[v.label] }).click();
    await expect(page).toHaveURL(new RegExp(`#/${v.key}$`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(en[v.label]);
    await expect(nav.getByRole("link", { name: en[v.label] })).toHaveAttribute("aria-current", "page");
  }
  expect(errors).toEqual([]);
});

test("help opens from the top bar", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: en["topbar.help"] }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(en["nav.help"]);
});

test("theme choice survives a reload", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: new RegExp(en["topbar.userMenu"]) }).click();
  await page.getByRole("menuitemradio", { name: en["theme.light"] }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("menu collapse survives a reload", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: en["nav.collapseMenu"] }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-nav", "collapsed");
});

test("browser back and forward follow the pages", async ({ page }) => {
  await page.goto("/#/parts");
  await page.goto("/#/quotes");
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(en["nav.parts"]);
});

test("old links open SAP Monitor", async ({ page }) => {
  await page.goto("/#/sap");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(en["nav.sapMonitor"]);
});

for (const theme of ["dark", "light"] as const) {
  test(`no serious accessibility issues (${theme})`, async ({ page }) => {
    await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
    for (const v of MENU) {
      await page.goto(`/#/${v.key}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(en[v.label]);
      const result = await new AxeBuilder({ page }).analyze();
      const serious = result.violations.filter((x) => x.impact === "serious" || x.impact === "critical");
      expect(serious.map((x) => `${v.key}: ${x.id} - ${x.help}`)).toEqual([]);
    }
  });
}
