/** M9.5 (decision 88): the Excel steps as one panel with four equal boxes, dark / light, and a step without its right. */
import { test } from "@playwright/test";
import { resolve } from "node:path";

test.setTimeout(120_000);
const OUT = resolve(import.meta.dirname, "../../docs/screenshots/M9.5");

for (const theme of ["dark", "light"])
  test(`M9.5 Excel steps (${theme})`, async ({ page }) => {
    await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
    await page.setViewportSize({ width: 1440, height: 900 });
    const dismiss = page.getByRole("button", { name: "Dismiss" });
    const shot = async (name: string) => {
      await page.getByTestId("excel-steps").waitFor({ timeout: 30_000 });
      while ((await dismiss.count()) > 0) await dismiss.first().click();
      await page.screenshot({ path: `${OUT}/${name}-${theme}.png`, animations: "disabled" });
    };
    await page.goto("/#/settings/workflow");
    await page.getByRole("switch", { name: "To-fill Excel" }).click({ timeout: 30_000 });
    await page.getByRole("button", { name: "Save" }).click();
    await page.getByText("Settings saved (1)").waitFor();
    await page.goto("/#/parts");
    await shot("01-steps");
    await page.goto("/#/settings/roles");
    await page.getByRole("checkbox", { name: "Create in SAP (SAP script / robot) - Admin" }).uncheck();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByText("Rights saved for 1 role(s)").waitFor();
    await page.goto("/#/parts");
    await shot("02-no-right");
  });
