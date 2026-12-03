import { test, type Page } from "@playwright/test";
import { resolve } from "node:path";

const OUT = resolve(import.meta.dirname, "../../docs/screenshots/M3.5");
const setup = async (page: Page, theme: string, height = 900) => {
  await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
  await page.setViewportSize({ width: 1440, height });
};
const shot = (page: Page, name: string, full = false) =>
  page.screenshot({ path: `${OUT}/${name}.png`, animations: "disabled", fullPage: full });

test("M3.5 remarks and attachments under the form (light)", async ({ page }) => {
  await setup(page, "light");
  await page.goto("/#/parts/SP-2026-00006");
  await page.locator(".part-form").waitFor({ timeout: 30_000 });
  await page
    .locator("#att-file")
    .setInputFiles([
      { name: "SKF 6205-2RSH datasheet.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(184_320, 1) },
    ]);
  await page.getByLabel("What is the file?").selectOption("photo");
  await page
    .locator("#att-file")
    .setInputFiles([
      { name: "bearing on shaft.jpg", mimeType: "image/jpeg", buffer: Buffer.alloc(1_258_291, 2) },
    ]);
  await page.getByTestId("attachments").getByText("bearing on shaft.jpg").waitFor();
  await page.getByLabel("Add remark").fill("Asked SKF for a shorter delivery time.");
  await page.locator(".part-extras").scrollIntoViewIfNeeded();
  await page.locator(".part-extras").screenshot({ path: `${OUT}/01-remarks-attachments.png` });
});

test("M3.5 parts list with selection (dark)", async ({ page }) => {
  await setup(page, "dark", 760);
  await page.goto("/#/parts");
  await page.locator("table.parts-grid tbody tr[data-row]").first().waitFor({ timeout: 30_000 });
  for (const n of ["M12 Inductive Sensor", "Pneumatic cylinder DSBC-32-100", "Energy chain link E2.15"])
    await page.getByRole("checkbox", { name: `Select ${n}`, exact: true }).check();
  await shot(page, "02-list-selection");
});

test("M3.5 bulk edit dialog (copper)", async ({ page }) => {
  await setup(page, "copper", 760);
  await page.goto("/#/parts");
  await page.locator("table.parts-grid tbody tr[data-row]").first().waitFor({ timeout: 30_000 });
  await page.getByRole("tab", { name: /^All/ }).click();
  for (const n of ["M12 Inductive Sensor", "Pneumatic cylinder DSBC-32-100", "Gear motor 0.37 kW"])
    await page.getByRole("checkbox", { name: `Select ${n}`, exact: true }).check();
  await page.getByRole("button", { name: "Edit selected (3)" }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("Field").selectOption("mrp_controller");
  await dlg.getByLabel("New value").fill("M01");
  await shot(page, "03-bulk-dialog");
  await dlg.getByRole("button", { name: "Set on 3 part(s)" }).click();
  await page.getByText(/changed, .* skipped/).waitFor();
  await shot(page, "04-bulk-result");
});
