import { test } from "@playwright/test";
import { resolve } from "node:path";

const OUT = resolve(import.meta.dirname, "../test-results/screenshots/M1.3");

test("M1.3 rights matrix (dark)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("sap.theme", "dark"));
  await page.goto("/#/settings/roles");
  await page.locator("table.rights-grid").waitFor({ timeout: 30_000 });
  await page.getByRole("checkbox", { name: "Import reference data from Excel - Key user" }).check();
  await page.evaluate(() => document.querySelector("main")?.scrollTo(0, 0));
  await page.getByRole("heading", { level: 1 }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/01-rights-matrix.png`, animations: "disabled" });
});

test("M1.3 users list + edit dialog (light)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("sap.theme", "light"));
  await page.goto("/#/settings/users");
  await page.locator("tr[data-user]").first().waitFor({ timeout: 30_000 });
  await page.screenshot({ path: `${OUT}/02-users.png`, animations: "disabled" });
  await page.getByRole("button", { name: /Edit Test Manager/ }).click();
  await page.screenshot({ path: `${OUT}/03-user-dialog.png`, animations: "disabled" });
});

test("M1.3 Requester sees read-only settings", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("sap.theme", "dark");
    sessionStorage.setItem("sap.actAs", "requester@example.invalid");
  });
  await page.goto("/#/settings/users");
  await page.locator("tr[data-user]").first().waitFor({ timeout: 30_000 });
  await page.screenshot({ path: `${OUT}/04-users-read-only.png`, animations: "disabled" });
});
