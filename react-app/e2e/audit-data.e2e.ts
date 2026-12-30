import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { test } from "./start-data";
import { readFileSync } from "node:fs";
import { en } from "../src/i18n/en";
import { confirmWith } from "./confirm";

async function changeSetting(page: Page) {
  await page.goto("/#/settings/general");
  await page.locator(".setting-row").first().waitFor({ timeout: 30_000 });
  await page.getByRole("radio", { name: en["option.APP"] }).check({ force: true });
  await page.getByRole("button", { name: en["common.save"] }).click();
  await expect(page.getByText("Settings saved (1)")).toBeVisible();
}

test("a saved setting shows in the audit log with its old and new value; filters work", async ({ page }) => {
  await changeSetting(page);
  await page.goto("/#/settings/audit");
  await page.locator(".audit-item").first().waitFor();
  const first = page.locator(".audit-item").first();
  await expect(first).toContainText("Changed");
  await expect(first).toContainText("Settings");
  await first.getByRole("button", { name: /field change/ }).click();
  await expect(first.locator("td.old")).toContainText(["EXCEL"]);
  await expect(first.locator("td.new")).toContainText(["APP"]);
  await page.getByLabel(en["audit.action"]).selectOption("import");
  await expect(page.locator(".audit-item").first()).toContainText("Import");
  await page.getByLabel(en["audit.action"]).selectOption("delete");
  await page.getByLabel(en["audit.what"]).selectOption("settings");
  await expect(page.getByText(en["audit.none"])).toBeVisible();
  await page.getByRole("button", { name: en["audit.clear"] }).click();
  await expect(page.locator(".audit-item").first()).toBeVisible();
});

test("Requester without the audit right sees a notice, not the log", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sap.actAs", "requester@example.invalid"));
  await page.goto("/#/settings/audit");
  await expect(page.getByText(en["audit.noRight"])).toBeVisible();
  await expect(page.locator(".audit-item")).toHaveCount(0);
});

test("backup download, change, restore: the change is undone", async ({ page }) => {
  await page.goto("/#/settings/data");
  const [dl] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: en["data.download"] }).click(),
  ]);
  const file = await dl.path();
  const json = JSON.parse(readFileSync(file, "utf8")) as { entities: { suppliers: unknown[] } };
  expect(json.entities.suppliers).toHaveLength(3552);

  await changeSetting(page);
  await page.goto("/#/settings/data");
  await page.locator('input[type="file"]').setInputFiles(file);
  await expect(page.locator('tr[data-entity="suppliers"]')).toContainText("3552");
  await page.getByRole("button", { name: en["data.restore"] }).click();
  await confirmWith(page, "Restore");
  await expect(page.getByText(/Backup restored/)).toBeVisible({ timeout: 30_000 });
  await page.goto("/#/settings/general");
  await page.locator(".setting-row").first().waitFor();
  await expect(page.getByRole("radio", { name: en["option.EXCEL"] })).toBeChecked();
});

test("a broken backup file is refused with the reasons", async ({ page }) => {
  await page.goto("/#/settings/data");
  await page.getByRole("button", { name: en["data.download"] }).waitFor({ timeout: 30_000 });
  await page.locator('input[type="file"]').setInputFiles({
    name: "bad.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        format: "sap-parts-automation-backup",
        version: 1,
        created_at: "2026-12-02",
        entities: { classes: [{ id: "a" }] },
      }),
    ),
  });
  await expect(page.getByRole("alert")).toContainText("bad.json cannot be restored");
  await expect(page.getByRole("alert")).toContainText("Classes row 1");
  await expect(page.getByRole("button", { name: en["data.restore"] })).toHaveCount(0);
});

for (const theme of ["dark", "light"]) {
  test(`audit log and data have no serious accessibility issues (${theme})`, async ({ page }) => {
    await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
    for (const tab of ["audit", "data"]) {
      await page.goto(`/#/settings/${tab}`);
      await page.locator(".panel").first().waitFor({ timeout: 30_000 });
      await page.waitForTimeout(300);
      const r = await new AxeBuilder({ page }).analyze();
      const bad = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(bad.map((v) => `${tab}: ${v.id} ${v.nodes[0]?.target}`)).toEqual([]);
    }
  });
}
