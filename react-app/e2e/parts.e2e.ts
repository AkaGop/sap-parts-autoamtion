import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./sample-data";
import { en } from "../src/i18n/en";
import { confirmWith } from "./confirm";

test("unknown part id", async ({ page }) => {
  await page.goto("/#/parts/SP-1999-00001");
  await expect(page.getByText(/not found/)).toBeVisible({ timeout: 30_000 });
});

test("a part is opened from its quote and goes back there; the page passes axe", async ({ page }) => {
  await page.goto("/#/parts/SP-2026-00001");
  await page.getByRole("heading", { level: 1, name: "M12 Inductive Sensor" }).waitFor({ timeout: 30_000 });
  await expect(page.locator(".page-head")).not.toContainText("SP-2026");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.locator(".page-head").getByRole("link").first().click();
  await expect(page).toHaveURL(/#\/quotes\/Q-2026-00001$/);
});

test("part form: live checks, pickers, save, locked part", async ({ page }) => {
  await page.goto("/#/parts/SP-2026-00002");
  const checks = page.getByTestId("part-checks");
  await expect(checks).toContainText("10 of 12 required fields filled");
  await expect(page.locator('[data-field="desc_de"]')).toHaveClass(/missing/); // empty = amber, not red
  await page.getByLabel("Description DE *").fill("Pneumatikzylinder DSBC-32-100");
  await page.getByLabel("Reorder point *").fill("2");
  await expect(checks).toContainText(en["parts.allFilled"]);

  // class: typo -> error with suggestions; click one
  await page.getByLabel("Class *").fill("ECL_B_27290391");
  await expect(checks).toContainText("1 mistake(s) to fix");
  await page.getByRole("group", { name: en["parts.didYouMean"] }).getByRole("button").first().click();
  await expect(checks).not.toContainText("mistake");

  // Use for: unknown line with "did you mean", then pick from the list
  await page.getByLabel("Use for (lines) *").fill("dms");
  await expect(page.locator('[data-field="use_for"]')).toContainText("did you mean: DSM");
  await page.getByLabel("Use for (lines) *").fill("ecp");
  await page.getByRole("combobox", { name: en["parts.addLine"] }).selectOption("DSM");
  await expect(page.getByLabel("Use for (lines) *")).toHaveValue("ecp; DSM");
  await expect(page.locator('[data-field="use_for"]')).toContainText("SAP text: DSM, ECP (8/30 characters)");

  await page.getByRole("button", { name: en["common.save"] }).click();
  await expect(page.getByText("“Pneumatic cylinder DSBC-32-100” saved")).toBeVisible();
  await expect(page.getByLabel("Use for (lines) *")).toHaveValue("DSM, ECP");
  await page.reload();
  await expect(page.getByLabel("Description DE *")).toHaveValue("Pneumatikzylinder DSBC-32-100");
  await expect(checks).toContainText(en["parts.allFilled"]);

  // a created part is locked
  await page.goto("/#/parts/SP-2026-00010");
  await expect(page.getByText("This part is Created and cannot be edited.")).toBeVisible();
  await expect(page.getByLabel("Description EN *")).toBeDisabled();
});

test("German and English suggestions: use, confirm, save", async ({ page }) => {
  await page.goto("/#/parts/SP-2026-00002");
  const checks = page.getByTestId("part-checks");
  await expect(page.getByTestId("desc_de-suggestion")).toContainText(
    "Suggestion (glossary): Pneumatikzylinder DSBC-32-100",
  );
  await page.getByTestId("desc_de-suggestion").getByRole("button", { name: en["parts.sugUse"] }).click();
  await expect(page.getByLabel("Description DE *")).toHaveValue("Pneumatikzylinder DSBC-32-100");
  await expect(page.getByTestId("desc_de-pending")).toBeVisible();
  await expect(checks).toContainText("German description is only a SUGGESTION");
  await page.getByTestId("desc_de-pending").getByRole("button", { name: en["parts.sugConfirm"] }).click();
  await expect(page.getByTestId("desc_de-pending")).toHaveCount(0);
  await expect(checks).not.toContainText("SUGGESTION");

  // English from German
  await page.getByLabel("Description EN *").fill("");
  await expect(page.getByTestId("desc_en-suggestion")).toContainText("Pneumatic cylinder DSBC-32-100");
  await page.getByTestId("desc_en-suggestion").getByRole("button", { name: en["parts.sugUse"] }).click();
  await expect(checks).toContainText("English description is only a SUGGESTION");
  await page.getByRole("button", { name: en["common.save"] }).click();
  await expect(page.getByText("“Pneumatic cylinder DSBC-32-100” saved")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("desc_en-pending")).toBeVisible(); // state is saved
  await page.getByLabel("Description EN *").fill("Pneumatic cylinder DSBC-32-100 Festo");
  await expect(page.getByTestId("desc_en-pending")).toHaveCount(0); // typed by a person = confirmed
});

test("Save and get text file, then change, cancel with a reason, reopen", async ({ page }) => {
  await page.goto("/#/parts/SP-2026-00001");
  const bar = page.getByTestId("part-actions");
  const submit = bar.getByRole("button", { name: en["wf.action.submit"] });
  await expect(submit).toBeDisabled({ timeout: 30_000 }); // German text is only a suggestion
  await bar.getByRole("button", { name: "1 mistake(s) - show the first" }).click();
  await page.getByTestId("desc_de-pending").getByRole("button", { name: en["parts.sugConfirm"] }).click();
  await submit.click(); // the unsaved change is saved first
  const dlg = page.getByRole("dialog");
  await expect(dlg).toContainText("P50 is the real SAP system");
  const download = page.waitForEvent("download");
  await dlg.getByRole("button", { name: en["wf.action.submit"] }).click();
  expect((await download).suggestedFilename()).toMatch(/^SAP_request_.*_P50\.txt$/);
  await expect(page.locator(".page-head .chip")).toHaveText(/Sent to SAP/i);
  await expect(page.getByLabel("Description EN *")).toBeDisabled();

  // a part SAP did not create can be changed again
  await page.goto("/#/parts/SP-2026-00006");
  await bar.getByRole("button", { name: en["wf.action.send_back"] }).click();
  await expect(page.locator(".page-head .chip")).toHaveText(/To fill/i);
  await bar.getByText(en["parts.more"], { exact: true }).click();
  await bar.getByRole("button", { name: en["wf.action.cancel"] }).click();
  await dlg.getByLabel(en["wf.reason"]).fill("no");
  await dlg.getByRole("button", { name: en["wf.action.cancel"] }).click();
  await expect(dlg.getByRole("alert")).toContainText("at least 5 characters");
  await dlg.getByLabel(en["wf.reason"]).fill("duplicate of the M18 sensor");
  await dlg.getByRole("button", { name: en["wf.action.cancel"] }).click();
  await expect(page.locator(".page-head .chip")).toHaveText(/Cancelled/i);
  await expect(page.getByTestId("workflow")).toContainText("duplicate of the M18 sensor");
  await bar.getByRole("button", { name: en["wf.action.reopen"] }).click();
  await expect(page.locator(".page-head .chip")).toHaveText(/To fill/i);
});

test("Manager: no edit, no submit; admin correction of a created part asks for a reason", async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem("sap.actAs", "manager@example.invalid"));
  await page.goto("/#/parts/SP-2026-00006");
  await expect(page.getByLabel("Description EN *")).toBeDisabled();
  const wf = page.getByTestId("part-actions");
  await expect(wf.getByRole("button", { name: en["wf.action.submit"] })).toHaveCount(0);
  await page.goto("/#/parts/SP-2026-00010");
  await expect(page.getByRole("button", { name: en["wf.adminStart"] })).toHaveCount(0);
});

test("admin correction of a created part", async ({ page }) => {
  await page.goto("/#/parts/SP-2026-00010");
  await expect(page.getByLabel("Moving price (EUR) *")).toBeDisabled();
  await page.getByRole("button", { name: en["wf.adminStart"] }).click();
  await expect(page.getByText(en["wf.adminNotice"])).toBeVisible();
  await page.getByLabel("Moving price (EUR) *").fill("199");
  await page.getByRole("button", { name: en["common.save"] }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel(en["wf.reason"]).fill("price corrected in SAP");
  await dlg.getByRole("button", { name: en["common.save"] }).click();
  await expect(page.getByText("“Gear motor 0.37 kW” saved")).toBeVisible();
  await expect(page.getByLabel("Moving price (EUR) *")).toHaveValue("199");
  await expect(page.getByLabel("Moving price (EUR) *")).toBeDisabled(); // correction mode ends after saving
});

test("remarks: a new remark is added with name and date, also on a sent part", async ({ page }) => {
  await page.goto("/#/parts/SP-2026-00009");
  const list = page.getByTestId("remarks");
  const add = page.getByRole("button", { name: en["rem.add"] });
  await expect(add).toBeDisabled({ timeout: 30_000 });
  for (const text of ["Asked SKF for a shorter delivery time.", "Answer: 2 weeks."]) {
    await page.getByLabel(en["rem.add"]).fill(text);
    await add.click();
    await expect(list.locator("li").last()).toContainText(text);
  }
  await expect(list.locator("li")).toHaveCount(2);
  await expect(page.getByLabel(en["rem.add"])).toHaveValue("");
});

test("attachments: upload, refuse a bad type, download, remove", async ({ page }) => {
  await page.goto("/#/parts/SP-2026-00001");
  await expect(page.getByText(en["att.none"])).toBeVisible();
  await page.getByLabel(en["att.kindLabel"]).selectOption("datasheet");
  await page.locator("#att-file").setInputFiles([
    { name: "6205 datasheet.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 demo") },
    { name: "run.exe", mimeType: "application/octet-stream", buffer: Buffer.from("MZ") },
  ]);
  const list = page.getByTestId("attachments");
  await expect(list).toContainText("6205 datasheet.pdf");
  await expect(list).toContainText("Datasheet");
  await expect(page.getByRole("alert")).toContainText("run.exe");
  const dl = page.waitForEvent("download");
  await list.getByRole("button", { name: "6205 datasheet.pdf", exact: true }).click();
  expect((await dl).suggestedFilename()).toBe("6205 datasheet.pdf");
  await list.getByRole("button", { name: "Remove 6205 datasheet.pdf" }).click();
  await confirmWith(page, "Remove");
  await expect(page.getByText(en["att.none"])).toBeVisible();
});

test("duplicate warning: live in the form (orange, does not block)", async ({ page }) => {
  await page.goto("/#/parts/SP-2026-00003");
  await expect(page.getByTestId("part-duplicates")).toHaveCount(0);
  await page.getByLabel("Manufacturer part number *").fill("dsbc 32 100 ppva n3");
  const dup = page.getByTestId("part-duplicates");
  await expect(dup).toContainText("Possible duplicates (1)");
  await expect(dup).toContainText("Pneumatic cylinder DSBC-32-100 (same Mfr Part Number)");
  await expect(dup).not.toContainText("SP-2026");
  await expect(dup.getByRole("link", { name: "Pneumatic cylinder DSBC-32-100" })).toHaveAttribute(
    "href",
    "#/parts/SP-2026-00002",
  );
  await page.getByRole("button", { name: en["common.save"] }).click();
  await expect(page.getByText("“Pressure regulator AW20” saved")).toBeVisible();
});
