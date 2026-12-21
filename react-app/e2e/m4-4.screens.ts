import { type Page } from "@playwright/test";
import { test } from "./start-data";
import { resolve } from "node:path";
import { dropFile, SAMPLES } from "./quote-drop";

test.setTimeout(120_000);
const OUT = resolve(import.meta.dirname, "../test-results/screenshots/M4.4");
const setup = async (page: Page, theme: string, height = 900) => {
  await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
  await page.setViewportSize({ width: 1440, height });
};
const shot = async (page: Page, name: string, full = false) => {
  const dismiss = page.getByRole("button", { name: "Dismiss" });
  while ((await dismiss.count()) > 0) await dismiss.first().click();
  return page.screenshot({ path: `${OUT}/${name}.png`, animations: "disabled", fullPage: full });
};
const upload = async (page: Page, file: string) => {
  await page.locator("#quote-file").setInputFiles(resolve(SAMPLES, file));
  await page
    .getByText(/quote\(s\), \d+ part\(s\) read/)
    .last()
    .waitFor({ timeout: 30_000 });
};

test("M4.4 upload and list (light)", async ({ page }) => {
  await setup(page, "light", 760);
  await page.goto("/#/quotes");
  await page.getByTestId("quote-drop").waitFor({ timeout: 30_000 });
  await shot(page, "01-upload-empty");
  const back = async () => {
    await page.getByTestId("quote-lines").waitFor({ timeout: 30_000 });
    await page.getByRole("link", { name: "All quotes" }).click();
    await page.getByTestId("quotes-table").waitFor();
  };
  await page
    .locator("#quote-file")
    .setInputFiles(resolve(SAMPLES, "synthetic/SCHMID quotation 20261234.pdf"));
  await back();
  await upload(page, "synthetic/AT&S spare part list F.HTB_ICS.MT-05E-0815.xlsx");
  await page.locator("#quote-file").setInputFiles(resolve(SAMPLES, "Stepan offer 16621-1.pdf"));
  await back();
  await page.mouse.move(0, 0);
  await shot(page, "02-quotes-list");
});

test("M4.4 quote detail with PDF highlight (dark)", async ({ page }) => {
  await setup(page, "dark", 1000);
  await page.goto("/#/quotes");
  await page.getByTestId("quote-drop").waitFor({ timeout: 30_000 });
  await dropFile(page, resolve(SAMPLES, "synthetic/Hirata Quote for Magazine Parts List.pdf"));
  await page.getByTestId("quote-lines").waitFor({ timeout: 30_000 });
  await page
    .getByRole("button", { name: /^Show pos\. .* in the file$/ })
    .nth(2)
    .click();
  await page.getByTestId("pdf-highlight").waitFor({ timeout: 30_000 });
  await shot(page, "03-quote-detail", true);
});

test("M4.4 Stepan offer: checks and highlight (copper)", async ({ page }) => {
  await setup(page, "copper", 900);
  await page.goto("/#/quotes");
  await page.getByTestId("quote-drop").waitFor({ timeout: 30_000 });
  await dropFile(page, resolve(SAMPLES, "Stepan offer 16621-1.pdf"));
  await page.getByTestId("pdf-highlight").waitFor({ timeout: 30_000 });
  const dismiss = page.getByRole("button", { name: "Dismiss" });
  while ((await dismiss.count()) > 0) await dismiss.first().click();
  await page.locator(".quote-review").scrollIntoViewIfNeeded();
  await page.locator(".quote-review").screenshot({ path: `${OUT}/04-pdf-highlight.png` });
});
