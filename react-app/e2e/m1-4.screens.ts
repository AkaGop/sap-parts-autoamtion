import { test } from "@playwright/test";
import { resolve } from "node:path";
import { en } from "../src/i18n/en";

const OUT = resolve(import.meta.dirname, "../test-results/screenshots/M1.4");

test("M1.4 audit log with a change opened (dark)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("sap.theme", "dark"));
  await page.goto("/#/settings/sapProfile");
  await page.locator("table.profile-grid").first().waitFor({ timeout: 30_000 });
  await page.getByLabel("storage_type", { exact: true }).fill("E20");
  await page.getByLabel("lot_size", { exact: true }).fill("EX");
  await page.getByRole("button", { name: en["common.save"] }).click();
  await page.getByText(/SAP profile saved/).waitFor();
  await page.goto("/#/settings/audit");
  const first = page.locator(".audit-item").first();
  await first.getByRole("button", { name: /field change/ }).click();
  await page.screenshot({ path: `${OUT}/01-audit-log.png`, animations: "disabled" });
});

test("M1.4 data: backup + restore preview (light)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("sap.theme", "light"));
  await page.goto("/#/settings/data");
  const [dl] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: en["data.download"] }).click(),
  ]);
  await page.locator('input[type="file"]').setInputFiles(await dl.path());
  await page.locator(".restore-preview").waitFor();
  await page.screenshot({
    path: `${OUT}/02-backup-restore-preview.png`,
    fullPage: true,
    animations: "disabled",
  });
});
