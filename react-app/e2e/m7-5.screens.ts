import { test, type Page } from "@playwright/test";
import { resolve } from "node:path";
import { SAMPLES } from "./quote-drop";

test.setTimeout(120_000);
const OUT = resolve(import.meta.dirname, "../../docs/screenshots/M7.5");
const setup = async (page: Page, theme: string, height = 900) => {
  await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
  await page.setViewportSize({ width: 1440, height });
};
const shot = async (page: Page, name: string, full = false) => {
  const dismiss = page.getByRole("button", { name: "Dismiss" });
  while ((await dismiss.count()) > 0) await dismiss.first().click();
  await page.mouse.move(0, 0);
  return page.screenshot({ path: `${OUT}/${name}.png`, animations: "disabled", fullPage: full });
};
const upload = async (page: Page, file: string) => {
  await page.locator("#quote-file").setInputFiles(resolve(SAMPLES, file));
  await page.getByTestId("quote-lines").waitFor({ timeout: 30_000 });
};

for (const theme of ["light", "dark"] as const) {
  test(`M7.5 quote parts: summary, search, result buttons (${theme})`, async ({ page }) => {
    await setup(page, theme, 1100);
    await page.goto("/#/quotes");
    await page.getByTestId("quote-drop").waitFor({ timeout: 30_000 });
    await upload(page, "synthetic/SCHMID quotation 20261234.pdf");
    await page.getByRole("link", { name: "All quotes" }).click();
    await upload(page, "synthetic/Hirata Quote for Magazine Parts List.pdf");
    await page.getByRole("checkbox", { name: "Tick pos. 01" }).check();
    await page.getByRole("button", { name: "Create parts (1)" }).click();
    await page.getByRole("dialog").getByLabel("SAP system").selectOption("C48");
    await page.getByRole("dialog").getByRole("button", { name: "Create 1 part(s)" }).click();
    await page.getByTestId("create-result").waitFor();
    await shot(page, `01-quote-parts-${theme}`);
    await page.getByRole("searchbox", { name: "Search part no. or description" }).fill("frame");
    await shot(page, `02-quote-search-${theme}`);
    await page.getByRole("link", { name: "All quotes" }).click();
    await page.getByTestId("quotes-table").waitFor();
    await shot(page, `03-quotes-list-progress-${theme}`);
  });
}
