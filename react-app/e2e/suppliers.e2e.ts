import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const rowsReady = (page: Page) =>
  page.locator("table.ref-grid tbody tr[data-row]").first().waitFor({ timeout: 30_000 });
const drawn = (page: Page) => page.locator("table.ref-grid tbody tr[data-row]").count();

test("suppliers: 3,552 rows, only the visible ones drawn; scrolling and search work", async ({ page }) => {
  await page.goto("/#/reference/suppliers");
  await rowsReady(page);
  await expect(page.getByTestId("ref-count")).toHaveText("3552 of 3552");
  expect(await drawn(page)).toBeLessThan(60);
  const wrap = page.locator(".table-wrap");
  await wrap.evaluate((el) => (el.scrollTop = el.scrollHeight));
  await expect(page.locator("table.ref-grid tbody tr[data-row]").last()).toBeVisible();
  expect(await drawn(page)).toBeLessThan(60);
  const t0 = Date.now();
  await page.getByRole("searchbox", { name: "Search Suppliers" }).fill("hirata");
  await expect(page.getByTestId("ref-count")).not.toHaveText("3552 of 3552");
  expect(Date.now() - t0).toBeLessThan(2000);
  await expect(page.locator('tr[data-row="HIRATA CORPORATION"]')).toBeVisible();
});

test("find a supplier: clear match vs. several candidates", async ({ page }) => {
  await page.goto("/#/reference/suppliers");
  await rowsReady(page);
  await page.getByLabel("Supplier name (as in the quote)").fill("Hirata Corporation");
  await expect(page.getByTestId("sup-try-result")).toContainText("Clear match: 467470 | HIRATA CORPORATION");
  await page.getByLabel("Supplier name (as in the quote)").fill("omron");
  await expect(page.getByTestId("sup-try-result")).toContainText("no clear match");
});

test("aliases: a number that is not in the master list is refused", async ({ page }) => {
  await page.goto("/#/reference/supplierAliases");
  await rowsReady(page);
  await page.getByRole("button", { name: "Edit Stepan GmbH" }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("SAP supplier no.").fill("999999");
  await dlg.getByRole("button", { name: "Save" }).click();
  await expect(dlg.getByRole("alert")).toContainText("not in the supplier master list");
});

test("glossary + suppliers pass axe", async ({ page }) => {
  for (const tab of ["suppliers", "glossary", "supplierAliases"]) {
    await page.goto(`/#/reference/${tab}`);
    await rowsReady(page);
    expect((await new AxeBuilder({ page }).analyze()).violations, tab).toEqual([]);
  }
});

test("a supplier number with an unreadable name exists (search by number) but is never offered by name", async ({
  page,
}) => {
  await page.goto("/#/reference/suppliers");
  await rowsReady(page);
  await page.getByRole("searchbox", { name: "Search Suppliers" }).fill("365042");
  await expect(page.getByTestId("ref-count")).toHaveText("1 of 3552");
  await expect(page.locator("table.ref-grid tbody tr[data-row]").first()).toContainText(
    "(name unreadable in the SAP export)",
  );
  await page.getByLabel("Supplier name (as in the quote)").fill("name unreadable in the SAP export");
  await expect(page.getByTestId("sup-try-result")).toContainText("No supplier found");
});
