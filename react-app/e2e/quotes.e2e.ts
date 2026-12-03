import { expect, test } from "@playwright/test";
import { resolve } from "node:path";
import { dropFile, SAMPLES } from "./quote-drop";

test("dropping the Stepan offer reads one line with its checks and shows it in the PDF", async ({ page }) => {
  await page.goto("/#/quotes");
  await expect(page.getByText("No quotes yet")).toBeVisible({ timeout: 30_000 });
  await dropFile(page, resolve(SAMPLES, "Stepan offer 16621-1.pdf"));
  await expect(page.getByRole("heading", { name: "Stepan GmbH · 16621-1" })).toBeVisible({ timeout: 30_000 });
  const lines = page.getByTestId("quote-lines").locator("tbody tr");
  await expect(lines).toHaveCount(1);
  await expect(lines.first()).toContainText("KQG2L12-02S");
  await expect(lines.first()).toContainText("Description has 42 characters");
  await expect(lines.first()).toContainText("Description is German");
  await expect(lines.first().locator(".chip").last()).toHaveText("Check");
  await expect(page.getByTestId("quote-issues")).toContainText("valid until 30.10.2026");
  await expect(page.getByTestId("quote-issues")).toContainText("Minimum order amount 150.00 EUR");
  await expect(page.getByTestId("quote-fields")).toContainText("962.90 EUR");
  await expect(page.getByTestId("pdf-highlight")).toBeVisible({ timeout: 30_000 });

  await page.getByRole("link", { name: "All quotes" }).click();
  await expect(page.getByTestId("quotes-table").locator("tbody tr")).toHaveCount(1);
  await expect(page.getByTestId("quotes-table")).toContainText("1 to check");
});

test("a file that is not a quote is refused with the reason", async ({ page }) => {
  await page.goto("/#/quotes");
  await page.getByTestId("quote-drop").waitFor({ timeout: 30_000 });
  await page
    .locator("#quote-file")
    .setInputFiles({ name: "notes.docx", mimeType: "application/msword", buffer: Buffer.from("x") });
  await expect(page.getByRole("alert")).toContainText("notes.docx: Only PDF quotes");
});

test("a spare part list gives one quote per supplier", async ({ page }) => {
  await page.goto("/#/quotes");
  await page.getByTestId("quote-drop").waitFor({ timeout: 30_000 });
  await page
    .locator("#quote-file")
    .setInputFiles(resolve(SAMPLES, "synthetic/AT&S spare part list F.HTB_ICS.MT-05E-0815.xlsx"));
  await expect(page.getByText(/quote\(s\), \d+ part\(s\) read/)).toBeVisible({ timeout: 30_000 });
  expect(await page.getByTestId("quotes-table").locator("tbody tr").count()).toBeGreaterThan(1);
});

test("ticked quote lines become prefilled parts in To fill", async ({ page }) => {
  await page.goto("/#/quotes");
  await page.getByTestId("quote-drop").waitFor({ timeout: 30_000 });
  await page
    .locator("#quote-file")
    .setInputFiles(resolve(SAMPLES, "synthetic/Hirata Quote for Magazine Parts List.pdf"));
  await page.getByTestId("quote-lines").waitFor({ timeout: 30_000 });
  await page.getByRole("checkbox", { name: "Tick pos. 01" }).check();
  await page.getByRole("checkbox", { name: "Tick pos. 02" }).check();
  await page.getByRole("button", { name: "Create parts (2)" }).click();
  const dlg = page.getByRole("dialog");
  await expect(dlg.getByTestId("create-lines").locator("li")).toHaveCount(2);
  await dlg.getByLabel("SAP system").selectOption("C48");
  await dlg.getByRole("button", { name: "Create 2 part(s)" }).click();
  await expect(page.getByText("2 part(s) created, 0 skipped")).toBeVisible();
  const links = page.getByTestId("create-result").getByRole("link");
  await expect(links).toHaveCount(2);
  await expect(page.getByRole("checkbox", { name: "Tick pos. 01" })).toBeDisabled();
  // the result names the part by its description, never by the internal id (decision 74)
  await expect(links.first()).toHaveText("Bottom Frame");
  const quoteUrl = page.url();
  await links.first().click();
  await expect(page.getByRole("heading", { name: "Bottom Frame" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("C48 · To fill")).toBeVisible();
  await expect(page.locator(".page-head")).not.toContainText("SP-20");
  await expect(page.locator("#pf-mfr_part_no")).toHaveValue("320-A272-M04-101");
  await expect(page.locator("#pf-manufacturer_no")).toHaveValue("467470");
  await page.goto(quoteUrl); // "Created as" shows the name too
  await page.getByTestId("quote-lines").waitFor({ timeout: 30_000 });
  await expect(page.getByTestId("quote-lines")).toContainText("Bottom Frame");
  await expect(page.getByTestId("quote-lines")).not.toContainText("SP-20");
  await page.goto("/#/parts");
  await expect(page.locator("table.parts-grid")).toContainText("Bottom Frame");
});

test("M7.5: search, result buttons, summary, tidy text, PCS; list search and progress", async ({ page }) => {
  await page.goto("/#/quotes");
  await page.getByTestId("quote-drop").waitFor({ timeout: 30_000 });
  await page
    .locator("#quote-file")
    .setInputFiles(resolve(SAMPLES, "synthetic/Hirata Quote for Magazine Parts List.pdf"));
  const rows = page.getByTestId("quote-lines").locator("tbody tr");
  await expect(rows).toHaveCount(9, { timeout: 30_000 });
  await expect(page.getByTestId("quote-summary")).toHaveText(
    "9 parts · 9 OK · 0 to check · 0 already created",
  );
  await expect(rows.first()).toContainText("Bottom Frame");
  await expect(rows.first()).toContainText("1 PCS");
  await expect(rows.filter({ hasText: "Pad Cover" })).toContainText("6 PCS");
  await expect(page.getByRole("radio", { name: "All (9)" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Check (0)" })).toBeDisabled();
  await page.getByRole("searchbox", { name: "Search part no. or description" }).fill("frame");
  await expect(rows).toHaveCount(2);
  await page.getByRole("searchbox", { name: "Search part no. or description" }).fill("HR-GF");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Finger Left");
  await page.getByRole("searchbox", { name: "Search part no. or description" }).fill("nothing like this");
  await expect(page.getByText("No part matches the search or filter.")).toBeVisible();

  await page.getByRole("link", { name: "All quotes" }).click();
  await expect(page.getByTestId("quote-progress")).toHaveText("0 of 9 created");
  const search = page.getByRole("searchbox", { name: /Search supplier/ });
  await search.fill("320-A272-M04-112");
  await expect(page.getByTestId("quotes-table").locator("tbody tr")).toHaveCount(1);
  await search.fill("no such part");
  await expect(page.getByText("No quote matches.")).toBeVisible();
  await search.fill("");
  await page.getByRole("radio", { name: "Done" }).check({ force: true });
  await expect(page.getByText("No quote matches.")).toBeVisible();
  await page.getByRole("radio", { name: "Open" }).check({ force: true });
  await expect(page.getByTestId("quotes-table").locator("tbody tr")).toHaveCount(1);
});
