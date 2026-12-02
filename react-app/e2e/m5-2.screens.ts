import { test, type Page } from "@playwright/test";
import { resolve } from "node:path";

const OUT = resolve(import.meta.dirname, "../../docs/screenshots/M5.2");
const setup = async (page: Page, theme: string, height = 900) => {
  await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
  await page.setViewportSize({ width: 1440, height });
};

test("M5.2 Export for SAP dialog and hand-over file preview", async ({ page }) => {
  test.setTimeout(120_000);
  await setup(page, "light", 900);
  await page.goto("/#/sap");
  await page.getByTestId("sap-queue").waitFor({ timeout: 30_000 });
  await page.getByRole("button", { name: "Export for SAP" }).click();
  const dlg = page.getByRole("dialog", { name: "Export for SAP" });
  await dlg.locator("#ex-system").selectOption("P50");
  await dlg.getByTestId("export-parts").locator("li").nth(1).waitFor();
  await page.screenshot({ path: `${OUT}/01-export-dialog.png`, animations: "disabled" });
  const download = page.waitForEvent("download");
  await dlg.getByRole("button", { name: /^Export \d part/ }).click();
  await download;
  await page.getByTestId("handover-preview").waitFor();
  for (const b of await page.getByRole("button", { name: "Dismiss" }).all())
    await b.click({ timeout: 2000 }).catch(() => {});
  await page.screenshot({ path: `${OUT}/02-handover-preview.png`, animations: "disabled", fullPage: true });
});

test("M5.2 queue with a hand-over (dark)", async ({ page }) => {
  test.setTimeout(120_000);
  await setup(page, "dark", 900);
  await page.goto("/#/sap");
  await page.getByTestId("sap-queue").waitFor({ timeout: 30_000 });
  await page.getByRole("button", { name: "Export for SAP" }).click();
  const dlg = page.getByRole("dialog", { name: "Export for SAP" });
  await dlg.locator("#ex-system").selectOption("P50");
  await dlg.getByTestId("export-parts").locator("li").nth(1).waitFor();
  const download = page.waitForEvent("download");
  await dlg.getByRole("button", { name: /^Export \d part/ }).click();
  await download;
  await page.getByTestId("handover-preview").waitFor();
  await page.goto("/#/sap");
  await page.getByTestId("handovers").waitFor({ timeout: 30_000 });
  for (const b of await page.getByRole("button", { name: "Dismiss" }).all())
    await b.click({ timeout: 2000 }).catch(() => {});
  await page.screenshot({
    path: `${OUT}/03-queue-with-handover-dark.png`,
    animations: "disabled",
    fullPage: true,
  });
});
