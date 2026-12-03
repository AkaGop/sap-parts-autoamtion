import { test, type Page } from "@playwright/test";
import { resolve } from "node:path";
import { SAMPLES } from "./quote-drop";

test.setTimeout(120_000);
const OUT = resolve(import.meta.dirname, "../../docs/screenshots/M4.5");
const setup = async (page: Page, theme: string, height = 900) => {
  await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
  await page.setViewportSize({ width: 1440, height });
};
const dismiss = async (page: Page) => {
  const d = page.getByRole("button", { name: "Dismiss" });
  while ((await d.count()) > 0) await d.first().click();
};
const shot = async (page: Page, name: string, full = false) => {
  await dismiss(page);
  await page.mouse.move(0, 0);
  return page.screenshot({ path: `${OUT}/${name}.png`, animations: "disabled", fullPage: full });
};
const open = async (page: Page, file: string) => {
  await page.goto("/#/quotes");
  await page.getByTestId("quote-drop").waitFor({ timeout: 30_000 });
  await page.locator("#quote-file").setInputFiles(resolve(SAMPLES, file));
  await page.getByTestId("quote-lines").waitFor({ timeout: 30_000 });
};

test("M4.5 create parts dialog and result (light)", async ({ page }) => {
  await setup(page, "light", 900);
  await open(page, "synthetic/SCHMID quotation 20261234.pdf");
  await dismiss(page);
  await page.getByRole("checkbox", { name: "Tick all parts not created yet" }).check();
  await page.getByRole("button", { name: "Create parts (3)" }).click();
  await page.getByRole("dialog").getByTestId("create-lines").waitFor();
  await page.mouse.move(0, 0);
  await page.screenshot({ path: `${OUT}/01-create-dialog.png`, animations: "disabled" });
  await page.getByRole("dialog").getByRole("button", { name: "Create 3 part(s)" }).click();
  await page.getByTestId("create-result").waitFor();
  await dismiss(page);
  await page.locator(".quote-review").scrollIntoViewIfNeeded();
  await page
    .locator(".quote-review > .panel")
    .first()
    .screenshot({ path: `${OUT}/02-created-lines.png` });
});

test("M4.5 new part from a quote line (dark)", async ({ page }) => {
  await setup(page, "dark", 1100);
  await open(page, "Stepan offer 16621-1.pdf");
  await page.getByRole("checkbox", { name: "Tick pos. 1" }).check();
  await page.getByRole("button", { name: "Create parts (1)" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Create 1 part(s)" }).click();
  await page.getByTestId("create-result").getByRole("link").first().click();
  await page.locator(".part-form").waitFor({ timeout: 30_000 });
  await shot(page, "03-new-part");
  await page.goto("/#/parts");
  await page.locator("table.parts-grid tbody tr[data-row]").first().waitFor({ timeout: 30_000 });
  await shot(page, "04-parts-to-fill");
});
