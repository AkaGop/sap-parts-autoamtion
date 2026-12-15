import AxeBuilder from "@axe-core/playwright";
import { type Page } from "@playwright/test";
import { expect, test } from "./sample-data";
import { en } from "../src/i18n/en";

const rowsReady = (page: Page) =>
  page.locator("table.ref-grid tbody tr").first().waitFor({ timeout: 30_000 });

test("classes: search, sort, add, edit and delete a class", async ({ page }) => {
  await page.goto("/#/reference/classes");
  await rowsReady(page);
  await expect(page.getByTestId("ref-count")).toHaveText("289 of 289");
  await page.getByRole("searchbox", { name: "Search Classes" }).fill("pump");
  await expect(page.getByTestId("ref-count")).not.toHaveText("289 of 289");
  await page.getByRole("searchbox", { name: "Search Classes" }).fill("");

  await page.getByRole("button", { name: en["ref.add"], exact: true }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("Class *").fill("ecl_b_1234");
  await dlg.getByLabel("Keyword *").fill("Test keyword");
  await dlg.getByRole("button", { name: en["common.add"] }).click();
  await expect(dlg.getByRole("alert")).toContainText("ECL_B_ followed by 8 digits");
  await dlg.getByLabel("Class *").fill("ecl_b_12345678");
  await dlg.getByRole("button", { name: en["common.add"] }).click();
  await expect(page.getByText("“ECL_B_12345678” added")).toBeVisible();
  await expect(page.getByTestId("ref-count")).toHaveText("290 of 290");

  await page.getByRole("searchbox", { name: "Search Classes" }).fill("12345678");
  await page.getByRole("button", { name: "Edit ECL_B_12345678" }).click();
  await page.getByRole("dialog").getByLabel("Keyword *").fill("Changed keyword");
  await page.getByRole("dialog").getByRole("button", { name: en["common.saveShort"] }).click();
  await expect(page.locator('tr[data-row="ECL_B_12345678"]')).toContainText("Changed keyword");

  await page.getByRole("button", { name: "Delete ECL_B_12345678" }).click();
  await page.getByRole("dialog").getByRole("button", { name: en["common.delete"] }).click();
  await expect(page.getByText("“ECL_B_12345678” deleted")).toBeVisible();
  await expect(page.getByTestId("ref-count")).toHaveText("0 of 289");
});

test("columns sort on click (aria-sort follows)", async ({ page }) => {
  await page.goto("/#/reference/exchangeRates");
  await rowsReady(page);
  const first = () => page.locator("table.ref-grid tbody tr").first();
  await expect(first()).toContainText("CHF");
  const rate = page.getByRole("columnheader", { name: /1 unit = x EUR/ });
  await rate.getByRole("button").click();
  await expect(rate).toHaveAttribute("aria-sort", "ascending");
  await expect(first()).toContainText("JPY");
  await rate.getByRole("button").click();
  await expect(rate).toHaveAttribute("aria-sort", "descending");
  await expect(first()).toContainText("CHF");
});

test("tool lines: try Use for, and a line used by a group cannot be deleted", async ({ page }) => {
  await page.goto("/#/reference/toolLines");
  await rowsReady(page);
  await page
    .getByLabel(en["ref.tryLabel"], { exact: true })
    .fill("dsm; Manual Basket Loader, buffer (dfx, uby)");
  await expect(page.getByTestId("use-for-text")).toHaveText("DFX, DSM, ELP, ENY, UBY");
  await page.getByLabel(en["ref.tryLabel"], { exact: true }).fill("n/a, DSM");
  await expect(page.getByRole("alert")).toContainText("N/A must be the only entry");

  await page.getByRole("searchbox", { name: "Search Tool lines" }).fill("ETS");
  await page.getByRole("button", { name: "Delete ETS", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: en["common.delete"] }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("used by the group(s)");
  await page.keyboard.press("Escape");

  // DSM is used by sample parts: it can only be deactivated (decision 50)
  await page.getByRole("searchbox", { name: "Search Tool lines" }).fill("DSM");
  await page.getByRole("button", { name: "Delete DSM", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("is used by");
  await expect(page.getByRole("dialog").getByRole("button", { name: en["ref.deactivate"] })).toBeVisible();
});

test("Requester sees reference data read-only", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sap.actAs", "requester@example.invalid"));
  await page.goto("/#/reference/materialGroups");
  await rowsReady(page);
  await expect(page.getByText(en["ref.readOnly"])).toBeVisible();
  await expect(page.getByRole("button", { name: en["ref.add"], exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Edit / })).toHaveCount(0);
});

test("reference tabs and dialog pass axe", async ({ page }) => {
  for (const tab of ["classes", "toolLines", "charMap"]) {
    await page.goto(`/#/reference/${tab}`);
    await rowsReady(page);
    const r = await new AxeBuilder({ page }).analyze();
    expect(r.violations, tab).toEqual([]);
  }
  await page.getByRole("button", { name: en["ref.add"], exact: true }).click();
  await page.getByRole("dialog").waitFor();
  expect((await new AxeBuilder({ page }).include("dialog").analyze()).violations).toEqual([]);
});
