import { test, type Page } from "@playwright/test";
import { resolve } from "node:path";
import { exportP50, fillResults } from "./sap-results";

const OUT = resolve(import.meta.dirname, "../../docs/screenshots/M5.4");
const setup = async (page: Page, theme: string, height = 900) => {
  await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
  await page.setViewportSize({ width: 1440, height });
};
const dismiss = async (page: Page) => {
  await page.addStyleTag({ content: ".toast { display: none !important; }" });
  for (const b of await page.getByRole("button", { name: "Dismiss" }).all())
    await b.click({ timeout: 2000 }).catch(() => {});
};

for (const theme of ["light", "dark"]) {
  test(`M5.4 master list after SAP results (${theme})`, async ({ page }) => {
    test.setTimeout(120_000);
    await setup(page, theme, 760);
    const file = await fillResults(await exportP50(page), {
      2: { matnr: "6023101", status: "OK" },
      3: { matnr: "6023102", status: "OK" },
    });
    await page.locator("#result-file").setInputFiles(file);
    await page.getByRole("button", { name: /^Take \d result/ }).click();
    await page.getByText("2 part(s) created").waitFor();
    await page.getByRole("link", { name: "Master list" }).click();
    await page.getByTestId("master-list").waitFor();
    await dismiss(page);
    await page.screenshot({
      path: `${OUT}/0${theme === "light" ? 1 : 2}-master-list-${theme}.png`,
      animations: "disabled",
    });
  });
}
