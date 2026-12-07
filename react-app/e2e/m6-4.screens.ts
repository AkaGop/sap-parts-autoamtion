import { expect, test, type Page } from "@playwright/test";
import { resolve } from "node:path";
import { quoteToMasterList } from "./user-flow";

const OUT = resolve(import.meta.dirname, "../../docs/screenshots/M6.4");
const setup = async (page: Page, theme: string) => {
  await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
  await page.setViewportSize({ width: 1440, height: 900 });
};
/** Screenshot without toasts (hidden only for the shot - the flow still checks them). */
const shoot = async (page: Page, path: string) => {
  await page.mouse.move(0, 0);
  const style = await page.addStyleTag({ content: ".toast { display: none !important; }" });
  await page.waitForTimeout(250);
  await page.screenshot({ path });
  await style.evaluate((el) => (el as Element).remove());
};

test("M6.4 user test: quote to master list, every step (light)", async ({ page }) => {
  test.setTimeout(240_000);
  await setup(page, "light");
  await quoteToMasterList(page, (name) => shoot(page, `${OUT}/${name}-light.png`));
});

const FINAL: [string, string, string][] = [
  ["dashboard", "dash-kpis", "10-dashboard"],
  ["quotes", "quote-drop", "11-quotes"],
  ["parts", "parts-count", "12-parts"],
  ["sap", "sap-export", "13-sap-hand-over"],
  ["master-list", "", "14-master-list"],
  ["reference/classes", "", "15-reference-data"],
  ["settings/workflow", "", "16-settings"],
  ["help", "help-topics", "17-help"],
];

test("M6.4 final set, every page (dark)", async ({ page }) => {
  test.setTimeout(240_000);
  await setup(page, "dark");
  for (const [route, testId, name] of FINAL) {
    await page.goto(`/#/${route}`);
    await expect(page.locator("main h1")).toBeVisible({ timeout: 30_000 });
    if (testId) await expect(page.getByTestId(testId)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("Loading", { exact: false })).toHaveCount(0);
    await shoot(page, `${OUT}/${name}-dark.png`);
  }
});
