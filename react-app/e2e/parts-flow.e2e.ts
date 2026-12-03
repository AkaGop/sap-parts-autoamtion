/** M7.6: quote parts -> Next step -> Save and next -> Submit selected -> With SAP; no internal id on the screen. */
import { expect, test, type Page } from "@playwright/test";
import { resolve } from "node:path";
import { SAMPLES } from "./quote-drop";

test.setTimeout(120_000);
const rows = (page: Page) => page.locator("table.parts-grid tbody tr[data-row]");

test("Hirata parts: next step, Save and next, Submit selected", async ({ page }) => {
  // two parts from the Hirata price list
  await page.goto("/#/quotes");
  await page.getByTestId("quote-drop").waitFor({ timeout: 30_000 });
  await page
    .locator("#quote-file")
    .setInputFiles(resolve(SAMPLES, "synthetic/Hirata Quote for Magazine Parts List.pdf"));
  await page.getByTestId("quote-lines").waitFor({ timeout: 30_000 });
  for (const pos of ["01", "02"]) await page.getByRole("checkbox", { name: `Tick pos. ${pos}` }).check();
  await page.getByRole("button", { name: "Create parts (2)" }).click();
  await page.getByRole("dialog").getByLabel("SAP system").selectOption("C48");
  await page.getByRole("dialog").getByRole("button", { name: "Create 2 part(s)" }).click();
  await expect(page.getByText("2 part(s) created, 0 skipped")).toBeVisible();

  // the list opens on To fill, newest first; no internal id anywhere in the table
  await page.goto("/#/parts");
  await rows(page).first().waitFor({ timeout: 30_000 });
  await expect(page.getByRole("tab", { name: "To fill (7)" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("table.parts-grid")).not.toContainText(/SP-\d{4}-\d{5}/);
  const first = rows(page).first();
  await expect(first).toContainText("Top Frame"); // pos. 02 was created last

  // row click -> preview; Next step -> form at the first missing field
  await first.locator(".chip").click(); // anywhere on the row
  const preview = page.getByTestId("part-preview");
  await expect(preview).toContainText("field(s) missing");
  await expect(preview).toContainText(/Internal ID SP-/);
  await first.getByTestId("next-step").getByRole("button").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Top Frame");
  await expect(page.getByTestId("part-position")).toHaveText("Part 1 of 7");
  await expect(page.locator(":focus")).toHaveAttribute("id", /^pf-/);
  const bar = page.getByTestId("part-actions");
  await expect(bar).toContainText("field(s) missing - show the first");
  await expect(bar.getByRole("button", { name: "Submit (complete)" })).toBeDisabled();

  // Save and next walks through the parts to fill
  await page.getByLabel("Planned delivery time (days) *").fill("30");
  await bar.getByRole("button", { name: "Save and next" }).click();
  await expect(page.getByTestId("part-position")).toHaveText("Part 2 of 7");
  await page.getByRole("button", { name: "Previous part" }).click();
  await expect(page.getByLabel("Planned delivery time (days) *")).toHaveValue("30");

  // a complete demo part: confirm the German text and save
  await page.goto("/#/parts/SP-2026-00001");
  await page.getByTestId("desc_de-pending").getByRole("button", { name: "Confirm" }).click();
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.getByText("“M12 Inductive Sensor” saved")).toBeVisible();

  // Submit selected: complete parts go on, the others stay with the reason
  await page.goto("/#/parts");
  await rows(page).first().waitFor({ timeout: 30_000 });
  await page.getByRole("checkbox", { name: "Select M12 Inductive Sensor", exact: true }).check();
  await page.getByRole("checkbox", { name: "Select Top Frame", exact: true }).check();
  await page.getByRole("button", { name: "Submit selected (2)" }).click();
  const result = page.getByTestId("submit-result");
  await expect(result).toContainText("1 part(s) submitted");
  await expect(result).toContainText("Not submitted (1)");
  await expect(result).toContainText(/Top Frame: \d+ field\(s\) missing/);
  await expect(result).not.toContainText("SP-20");
  await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).last().click();
  await expect(page.getByRole("tab", { name: "To fill (6)" })).toBeVisible();
  await page.getByRole("tab", { name: "With SAP (5)" }).click();
  await expect(page.locator("table.parts-grid")).toContainText("M12 Inductive Sensor");
  await expect(rows(page).filter({ hasText: "M12 Inductive Sensor" }).getByTestId("next-step")).toHaveText(
    "Export for SAP",
  );
});
