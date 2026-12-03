import { test, type Page } from "@playwright/test";
import { resolve } from "node:path";

test.setTimeout(120_000);
const OUT = resolve(import.meta.dirname, "../../docs/screenshots/M7.6");
const setup = async (page: Page, theme: string, height = 900) => {
  await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
  await page.setViewportSize({ width: 1440, height });
};
const dismissToasts = async (page: Page) => {
  const dismiss = page.getByRole("button", { name: "Dismiss" });
  while ((await dismiss.count()) > 0) await dismiss.first().click();
};
const shot = async (page: Page, name: string, dismiss = true) => {
  if (dismiss) await dismissToasts(page);
  await page.mouse.move(0, 0);
  return page.screenshot({ path: `${OUT}/${name}.png`, animations: "disabled" });
};
const list = async (page: Page) => {
  await page.goto("/#/parts");
  await page.locator("table.parts-grid tbody tr[data-row]").first().waitFor({ timeout: 30_000 });
};

test("M7.6 parts list: To fill with the preview (light)", async ({ page }) => {
  await setup(page, "light");
  await list(page);
  await page.getByRole("button", { name: "Show Pneumatic cylinder DSBC-32-100" }).click();
  await page.getByTestId("part-preview").waitFor();
  await shot(page, "01-list-preview-light");
});

test("M7.6 parts list: All with Filters open (dark)", async ({ page }) => {
  await setup(page, "dark");
  await list(page);
  await page.getByRole("tab", { name: /^All/ }).click();
  await page.getByText("Filters", { exact: true }).click();
  await page.getByLabel("Show cancelled").check();
  await shot(page, "02-all-filters-dark");
});

test("M7.6 part form: progress, amber fields, sticky bar (dark)", async ({ page }) => {
  await setup(page, "dark");
  await list(page);
  await page.getByRole("link", { name: "Edit Pneumatic cylinder DSBC-32-100" }).click();
  await page.getByTestId("part-actions").waitFor({ timeout: 30_000 });
  await page.getByLabel("Planned delivery time (days) *").fill("12");
  await page.locator(".page-head").scrollIntoViewIfNeeded();
  await shot(page, "03-form-progress-dark");
});

test("M7.6 part form: More menu (light)", async ({ page }) => {
  await setup(page, "light");
  await page.goto("/#/parts/SP-2026-00004");
  await page.getByTestId("part-actions").waitFor({ timeout: 30_000 });
  await page.getByTestId("part-actions").getByText("More", { exact: true }).click();
  await shot(page, "04-form-more-light");
});

test("M7.6 Submit selected: result (light)", async ({ page }) => {
  await setup(page, "light");
  await page.goto("/#/parts/SP-2026-00001");
  await page.getByTestId("desc_de-pending").getByRole("button", { name: "Confirm" }).click();
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await page.getByText("“M12 Inductive Sensor” saved").waitFor();
  await list(page);
  for (const n of ["M12 Inductive Sensor", "Pneumatic cylinder DSBC-32-100", "Energy chain link E2.15"])
    await page.getByRole("checkbox", { name: `Select ${n}`, exact: true }).check();
  await dismissToasts(page);
  await page.getByRole("button", { name: "Submit selected (3)" }).click();
  await page.getByTestId("submit-result").waitFor();
  await shot(page, "05-submit-selected-light", false); // the result toast stays: it belongs to the picture
});
