/**
 * M6.4 user test: the whole way of one spare part through every role (shared by user-flow.e2e.ts and the
 * M6.4 screenshots): supplier quote (PDF) -> part -> filled, submitted -> approved -> Create in SAP ->
 * results back -> master list -> dashboard.
 */
import { expect, type Page } from "@playwright/test";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { SAMPLES } from "./quote-drop";
import { fillResults, openSapTab } from "./sap-results";

export type Shot = (name: string) => Promise<void>;

async function actAs(page: Page, name: RegExp) {
  await page.getByRole("button", { name: /User menu/ }).click();
  await page.getByRole("menuitemradio", { name }).click();
  await expect(page.getByTestId("user-roles")).toBeVisible();
  await page.keyboard.press("Escape"); // the menu stays open to show the roles
  await expect(page.getByRole("menu", { name: "User menu" })).toHaveCount(0);
}

async function setField(page: Page, id: string, value: string) {
  const el = page.locator(`#pf-${id}`);
  if ((await el.evaluate((e) => e.tagName)) === "SELECT") await el.selectOption(value);
  else await el.fill(value);
}

export async function quoteToMasterList(page: Page, shot: Shot = async () => {}) {
  const checks = page.getByTestId("part-checks");
  const workflow = page.getByTestId("part-actions");
  const chip = page.locator(".page-head .chip");

  // Admin: approval step on
  await page.goto("/#/settings/workflow");
  await page.locator(".setting-row").first().waitFor({ timeout: 30_000 });
  await page.getByRole("switch", { name: "Approval step" }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Settings saved (1)")).toBeVisible();

  // Requester: upload the supplier quote, tick the line, create the part
  await actAs(page, /Test Requester/);
  await page.goto("/#/quotes");
  await page.getByTestId("quote-drop").waitFor({ timeout: 30_000 });
  await page.locator("#quote-file").setInputFiles(resolve(SAMPLES, "Stepan offer 16621-1.pdf"));
  await expect(page.getByRole("heading", { name: "Stepan GmbH · 16621-1" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("pdf-highlight")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("checkbox", { name: "Tick pos. 1" }).check();
  await shot("01-quote-read");
  await page.getByRole("button", { name: "Create parts (1)" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Create 1 part(s)" }).click();
  await page.getByTestId("create-result").getByRole("link").first().click();
  await expect(page.locator("#pf-mfr_part_no")).toHaveValue("10018994", { timeout: 30_000 });
  // the internal id is not on the screen (decision 74); it is in the address
  const id = page.url().match(/SP-\d{4}-\d{5}/)![0];
  await expect(page.locator(".page-head")).not.toContainText(id);
  await expect(checks).toContainText("required fields filled");
  await shot("02-part-prefilled");

  // Requester: confirm the texts, fill the rest, submit
  for (const f of ["desc_de", "desc_en"])
    await page.getByTestId(`${f}-pending`).getByRole("button", { name: "Confirm" }).click();
  await setField(page, "material_group", "3607");
  await setField(page, "class_name", "ECL_B_37070551");
  await setField(page, "use_for", "DSM; ECP");
  await setField(page, "country_origin", "DE");
  await setField(page, "reorder_point", "2");
  await setField(page, "planned_deliv_time", "10");
  await expect(checks).toContainText("All required fields are filled", { timeout: 10_000 });
  await expect(checks).not.toContainText("mistake");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.getByText(/” saved$/)).toBeVisible();
  await workflow.getByRole("button", { name: "Submit (complete)" }).click();
  await expect(chip).toHaveText(/Ready for check/i);

  // Manager: approve
  await actAs(page, /Test Manager/);
  await page.goto(`/#/parts/${id}`);
  await workflow.getByRole("button", { name: "Approve" }).click();
  await expect(chip).toHaveText(/Ready for SAP/i);
  await shot("03-approved");

  // Key user: Create in SAP (only this part)
  await actAs(page, /Key User/i);
  await openSapTab(page, "To export");
  await page.getByTestId("sap-export").locator("tbody tr").first().waitFor({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Export for SAP" })).toHaveCount(0); // hidden (decision 79)
  await page.getByRole("button", { name: "Create in SAP" }).click();
  const dlg = page.getByRole("dialog", { name: "Create in SAP" });
  await dlg.locator("#ex-system").selectOption("P50");
  await dlg.getByTestId("export-parts").locator("li").first().waitFor();
  for (const box of await dlg.getByTestId("export-parts").getByRole("checkbox").all())
    if ((await box.getAttribute("id")) !== `ex-${id}`) await box.uncheck();
  await dlg.locator(`#ex-${id}`).check();
  await shot("04-export");
  const download = page.waitForEvent("download");
  await dlg.getByRole("button", { name: "Create 1 part(s) in SAP" }).click();
  const file = join(tmpdir(), `SAP_request_user-flow-${Date.now()}_P50.txt`);
  await (await download).saveAs(file);
  await expect(page.getByTestId("sap-waiting").locator(`tr[data-row="${id}"]`)).toBeVisible();

  // create_in_sap.vbs writes the results file; the Key user imports it
  const results = await fillResults(file, { 2: { matnr: "6024242", status: "OK" } });
  await page.locator("#result-file").setInputFiles(results);
  await expect(page.getByTestId("import-preview")).toContainText("6024242");
  await shot("05-results-preview");
  await page.getByRole("button", { name: "Take 1 result(s)" }).click();
  await expect(page.getByText("1 part(s) created, 0 not created")).toBeVisible();

  // the part is Created and locked; the master list has its row
  await page.goto(`/#/parts/${id}`);
  await expect(chip).toHaveText(/Created/i, { timeout: 30_000 });
  await expect(page.locator("#pf-desc_en")).toBeDisabled();
  await page.goto("/#/master-list");
  const row = page.getByTestId("master-list").locator("tbody tr", { hasText: "6024242" });
  await expect(row).toContainText("10018994", { timeout: 30_000 });
  await shot("06-master-list");

  // dashboard: created this month, lead time counted from the quote
  await page.goto("/#/dashboard");
  await expect(page.getByTestId("dash-kpis")).toContainText("Created this month", { timeout: 30_000 });
  await expect(page.getByTestId("dash-lead")).toContainText("1 counted from the quote upload");
  await shot("07-dashboard");
  return id;
}
