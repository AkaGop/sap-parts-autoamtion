import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { en } from "../src/i18n/en";

const ready = (page: Page) =>
  page.locator("table.parts-grid tbody tr[data-row]").first().waitFor({ timeout: 30_000 });
const count = (page: Page) => page.getByTestId("parts-count");

test("status tabs with counts, search, filters, sort", async ({ page }) => {
  await page.goto("/#/parts");
  await ready(page);
  await expect(count(page)).toHaveText("16 of 16 parts");
  await page.getByRole("tab", { name: "To fill (5)" }).click();
  await expect(count(page)).toHaveText("5 of 16 parts");
  await page.getByRole("tab", { name: "All (16)" }).click();
  await page.getByRole("searchbox", { name: en["parts.search"] }).fill("sensor m12");
  await expect(count(page)).toHaveText("1 of 16 parts");
  await expect(page.getByRole("tab", { name: "To fill (1)" })).toBeVisible();
  await page.getByRole("button", { name: en["parts.clear"] }).click();
  await page.getByRole("combobox", { name: en["parts.filterSystem"] }).selectOption("C48");
  await expect(count(page)).toHaveText("1 of 16 parts");
  await page.getByRole("button", { name: en["parts.clear"] }).click();
  const price = page.getByRole("columnheader", { name: /Moving price/ });
  await price.getByRole("button").click();
  await expect(price).toHaveAttribute("aria-sort", "ascending");
  await expect(page.locator("table.parts-grid tbody tr[data-row]").first()).toContainText("3.90");
});

test("column choice and a saved view survive a reload", async ({ page }) => {
  await page.goto("/#/parts");
  await ready(page);
  await page.getByText(/^Columns \(10\)$/).click();
  await page.getByRole("checkbox", { name: "SAP system", exact: true }).check();
  await page.getByRole("checkbox", { name: "Changed", exact: true }).uncheck();
  await expect(page.getByRole("columnheader", { name: "SAP system" })).toBeVisible();
  await page.getByRole("tab", { name: /^Ready for SAP/ }).click();
  await page.getByRole("button", { name: en["parts.saveView"] }).click();
  await page.getByRole("dialog").getByLabel(en["parts.viewName"]).fill("SAP queue");
  await page.getByRole("dialog").getByRole("button", { name: en["common.saveShort"] }).click();
  await expect(page.getByText("View “SAP queue” saved")).toBeVisible();

  await page.getByRole("tab", { name: /^All/ }).click();
  await page.reload();
  await ready(page);
  await page.getByRole("combobox", { name: en["parts.views"] }).selectOption("SAP queue");
  await expect(count(page)).toHaveText("3 of 16 parts");
  await expect(page.getByRole("columnheader", { name: "SAP system" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Changed" })).toHaveCount(0);
  await page.getByRole("button", { name: "Delete view SAP queue" }).click();
  await expect(page.getByRole("combobox", { name: en["parts.views"] }).locator("option")).toHaveCount(1);
});

test("create a part, open it, find it in the list", async ({ page }) => {
  await page.goto("/#/parts");
  await ready(page);
  await page.getByRole("button", { name: en["parts.new"] }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel(en["parts.descEn"]).fill("x".repeat(41));
  await dlg.getByRole("button", { name: en["parts.create"] }).click();
  await expect(dlg.getByRole("alert")).toContainText("At most 40 characters");
  await dlg.getByLabel(en["parts.descEn"]).fill("Vacuum gauge VSP 3000");
  await dlg.getByRole("button", { name: en["parts.create"] }).click();
  await expect(page.getByText("Part SP-2026-00017 created")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Vacuum gauge VSP 3000");
  await page.getByRole("link", { name: en["parts.back"] }).click();
  await ready(page);
  await page.getByRole("searchbox", { name: en["parts.search"] }).fill("vacuum");
  await expect(page.locator('tr[data-row="SP-2026-00017"]')).toContainText("To fill");
});

test("Manager cannot create parts; unknown part id", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sap.actAs", "manager@example.invalid"));
  await page.goto("/#/parts");
  await ready(page);
  await expect(page.getByRole("button", { name: en["parts.new"] })).toHaveCount(0);
  await page.goto("/#/parts/SP-1999-00001");
  await expect(page.getByText("Part SP-1999-00001 not found")).toBeVisible();
});

test("parts list and detail pass axe", async ({ page }) => {
  await page.goto("/#/parts");
  await ready(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.locator('tr[data-row="SP-2026-00001"] a').click();
  await page.getByRole("heading", { level: 1, name: "M12 Inductive Sensor" }).waitFor();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test("part form: live checks, pickers, save, locked part", async ({ page }) => {
  await page.goto("/#/parts/SP-2026-00002");
  const checks = page.getByTestId("part-checks");
  await expect(checks).toContainText("2 errors, 0 warnings");
  await page.getByLabel("Description DE *").fill("Pneumatikzylinder DSBC-32-100");
  await page.getByLabel("Reorder point *").fill("2");
  await expect(checks).toContainText(en["parts.checksOk"]);

  // class: typo -> error with suggestions; click one
  await page.getByLabel("Class *").fill("ECL_B_27290391");
  await expect(checks).toContainText("1 errors");
  await page.getByRole("group", { name: en["parts.didYouMean"] }).getByRole("button").first().click();
  await expect(checks).toContainText(en["parts.checksOk"]);

  // Use for: unknown line with "did you mean", then pick from the list
  await page.getByLabel("Use for (lines) *").fill("dms");
  await expect(page.locator('[data-field="use_for"]')).toContainText("did you mean: DSM");
  await page.getByLabel("Use for (lines) *").fill("ecp");
  await page.getByRole("combobox", { name: en["parts.addLine"] }).selectOption("DSM");
  await expect(page.getByLabel("Use for (lines) *")).toHaveValue("ecp; DSM");
  await expect(page.locator('[data-field="use_for"]')).toContainText("SAP text: DSM, ECP (8/30 characters)");

  await page.getByRole("button", { name: en["common.save"] }).click();
  await expect(page.getByText("Part SP-2026-00002 saved")).toBeVisible();
  await expect(page.getByLabel("Use for (lines) *")).toHaveValue("DSM, ECP");
  await page.reload();
  await expect(page.getByLabel("Description DE *")).toHaveValue("Pneumatikzylinder DSBC-32-100");
  await expect(checks).toContainText(en["parts.checksOk"]);

  // a created part is locked
  await page.goto("/#/parts/SP-2026-00013");
  await expect(page.getByText(/Locked: a part in status Created/)).toBeVisible();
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
  await expect(page.getByText("Part SP-2026-00002 saved")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("desc_en-pending")).toBeVisible(); // state is saved
  await page.getByLabel("Description EN *").fill("Pneumatic cylinder DSBC-32-100 Festo");
  await expect(page.getByTestId("desc_en-pending")).toHaveCount(0); // typed by a person = confirmed
});

test("workflow: submit when complete, send back, cancel with reason, reopen", async ({ page }) => {
  await page.goto("/#/parts/SP-2026-00001");
  const wf = page.getByTestId("workflow");
  const submit = wf.getByRole("button", { name: en["wf.action.submit"] });
  await expect(submit).toBeDisabled(); // German text is only a suggestion
  await expect(wf).toContainText("Fix 1 check error(s) first");
  await page.getByTestId("desc_de-pending").getByRole("button", { name: en["parts.sugConfirm"] }).click();
  await expect(wf).toContainText(en["wf.saveFirst"]);
  await page.getByRole("button", { name: en["common.save"] }).click();
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(page.getByText("Part SP-2026-00001 submitted")).toBeVisible();
  await expect(page.locator(".page-head .chip")).toHaveText(/Ready for SAP/i); // approval is off
  await expect(wf).toContainText("Submitted by local.admin@example.invalid");
  await expect(page.getByLabel("Description EN *")).toBeDisabled();

  await wf.getByRole("button", { name: en["wf.action.send_back"] }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel(en["wf.reason"]).fill("no");
  await dlg.getByRole("button", { name: en["wf.action.send_back"] }).click();
  await expect(dlg.getByRole("alert")).toContainText("at least 5 characters");
  await dlg.getByLabel(en["wf.reason"]).fill("please check the class");
  await dlg.getByRole("button", { name: en["wf.action.send_back"] }).click();
  await expect(page.locator(".page-head .chip")).toHaveText(/To fill/i);
  await expect(page.getByTestId("remarks")).toContainText("sent back - please check the class");

  await wf.getByRole("button", { name: en["wf.action.cancel"] }).click();
  await dlg.getByLabel(en["wf.reason"]).fill("duplicate of SP-2026-00016");
  await dlg.getByRole("button", { name: en["wf.action.cancel"] }).click();
  await expect(page.locator(".page-head .chip")).toHaveText(/Cancelled/i);
  await expect(wf).toContainText("duplicate of SP-2026-00016");
  await wf.getByRole("button", { name: en["wf.action.reopen"] }).click();
  await expect(page.locator(".page-head .chip")).toHaveText(/To fill/i);
});

test("Manager: no edit, no submit; admin correction of a created part asks for a reason", async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem("sap.actAs", "manager@example.invalid"));
  await page.goto("/#/parts/SP-2026-00006");
  await expect(page.getByLabel("Description EN *")).toBeDisabled();
  const wf = page.getByTestId("workflow");
  await expect(wf.getByRole("button", { name: en["wf.action.approve"] })).toBeVisible();
  await expect(wf.getByRole("button", { name: en["wf.action.submit"] })).toHaveCount(0);
  await page.goto("/#/parts/SP-2026-00013");
  await expect(page.getByRole("button", { name: en["wf.adminStart"] })).toHaveCount(0);
});

test("admin correction of a created part", async ({ page }) => {
  await page.goto("/#/parts/SP-2026-00013");
  await expect(page.getByLabel("Moving price (EUR) *")).toBeDisabled();
  await page.getByRole("button", { name: en["wf.adminStart"] }).click();
  await expect(page.getByText(en["wf.adminNotice"])).toBeVisible();
  await page.getByLabel("Moving price (EUR) *").fill("199");
  await page.getByRole("button", { name: en["common.save"] }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel(en["wf.reason"]).fill("price corrected in SAP");
  await dlg.getByRole("button", { name: en["common.save"] }).click();
  await expect(page.getByText("Part SP-2026-00013 saved")).toBeVisible();
  await expect(page.getByLabel("Moving price (EUR) *")).toHaveValue("199");
  await expect(page.getByLabel("Moving price (EUR) *")).toBeDisabled(); // correction mode ends after saving
});

test("remarks: the log shows name and date, a new remark is appended", async ({ page }) => {
  await page.goto("/#/parts/SP-2026-00006");
  const list = page.getByTestId("remarks");
  await expect(list.locator("li")).toHaveCount(2);
  await expect(list).toContainText("quote Q-2026-118");
  await expect(page.getByRole("button", { name: en["rem.add"] })).toBeDisabled();
  await page.getByLabel(en["rem.add"]).fill("Asked SKF for a shorter delivery time.");
  await page.getByRole("button", { name: en["rem.add"] }).click();
  await expect(list.locator("li")).toHaveCount(3);
  await expect(list.locator("li").last()).toContainText("Asked SKF for a shorter delivery time.");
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
  page.once("dialog", (d) => void d.accept());
  await list.getByRole("button", { name: "Remove 6205 datasheet.pdf" }).click();
  await expect(page.getByText(en["att.none"])).toBeVisible();
});

test("bulk edit: set a field on selected parts, locked parts are skipped", async ({ page }) => {
  await page.goto("/#/parts");
  await ready(page);
  for (const id of ["SP-2026-00001", "SP-2026-00002", "SP-2026-00013"])
    await page.getByRole("checkbox", { name: `Select ${id}` }).check();
  await page.getByRole("button", { name: "Edit selected (3)" }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel(en["bulk.field"]).selectOption({ label: "Planned delivery time (days)" });
  await dlg.getByLabel(en["bulk.value"]).fill("abc");
  await dlg.getByRole("button", { name: "Set on 3 part(s)" }).click();
  await expect(dlg.getByRole("alert")).toContainText("not a number");
  await dlg.getByLabel(en["bulk.value"]).fill("21");
  await dlg.getByRole("button", { name: "Set on 3 part(s)" }).click();
  await expect(page.getByText("2 changed, 0 unchanged, 1 skipped")).toBeVisible();
  await expect(page.getByText(/Skipped: SP-2026-00013 \(status created\)/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Edit selected/ })).toHaveCount(0);
  await page.goto("/#/parts/SP-2026-00002");
  await expect(page.getByLabel(/Planned delivery time/)).toHaveValue("21");
});

test("bulk edit is not offered without the right", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sap.actAs", "manager@example.invalid"));
  await page.goto("/#/parts");
  await ready(page);
  await expect(page.getByRole("checkbox", { name: /^Select SP-/ })).toHaveCount(0);
});

test("duplicate warning: live in the form (orange, does not block), flag in the list", async ({ page }) => {
  await page.goto("/#/parts/SP-2026-00003");
  await expect(page.getByTestId("part-duplicates")).toHaveCount(0);
  await page.getByLabel("Manufacturer part number *").fill("dsbc 32 100 ppva n3");
  const dup = page.getByTestId("part-duplicates");
  await expect(dup).toContainText("Possible duplicates (1)");
  await expect(dup).toContainText("SP-2026-00002 (same Mfr Part Number)");
  await expect(dup.getByRole("link", { name: "SP-2026-00002" })).toHaveAttribute(
    "href",
    "#/parts/SP-2026-00002",
  );
  await page.getByRole("button", { name: en["common.save"] }).click();
  await expect(page.getByText("Part SP-2026-00003 saved")).toBeVisible();
  await page.goto("/#/parts");
  await ready(page);
  await expect(page.getByRole("img", { name: "Possible duplicate of SP-2026-00002" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Possible duplicate of SP-2026-00003" })).toBeVisible();
  await expect(page.getByRole("img", { name: /^Possible duplicate/ })).toHaveCount(2);
  const results = await new AxeBuilder({ page }).include("table.parts-grid").analyze();
  expect(results.violations).toEqual([]);
});
