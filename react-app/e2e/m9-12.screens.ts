/** M9.12: class suggestions in the preview and on the part page, Admin with all rights. */
import { expect } from "@playwright/test";
import { test } from "./start-data";
import { resolve } from "node:path";
import { fillExcel, HIRATA, pdfToExcel } from "./one-way";

const OUT = resolve(import.meta.dirname, "../../docs/screenshots/M9.12");

for (const [theme, width] of [
  ["dark", 1195],
  ["light", 1856],
] as const)
  test(`M9.12 class suggestions and Admin rights (${theme}, ${width} px)`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
    await page.setViewportSize({ width, height: 900 });
    const shot = async (name: string) => {
      await page.addStyleTag({ content: ".toast { display: none !important; }" });
      await page.mouse.move(0, 0);
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${OUT}/${name}-${theme}-${width}.png`, animations: "disabled" });
    };
    const excel = await pdfToExcel(page, HIRATA, { lines: 2, system: "C48" });
    await page
      .locator("#to-fill-file")
      .setInputFiles(await fillExcel(excel.path, { leave: { 1: ["class_ok"], 2: ["class_ok"] } }));
    await page.getByTestId("to-fill-preview").waitFor({ timeout: 30_000 });
    await page.getByText("Suggested, not checked").first().scrollIntoViewIfNeeded();
    await shot("01-preview-class-not-checked");
    await page.getByTestId("to-fill-save").click();
    await page.getByTestId("to-fill-result").getByRole("link").first().click();
    await page.getByTestId("class-tips").scrollIntoViewIfNeeded();
    await shot("02-part-page-class-buttons");
    await page.goto("/#/settings/roles");
    await expect(page.locator("table.rights-grid")).toBeVisible();
    await shot("03-admin-all-rights");
  });
