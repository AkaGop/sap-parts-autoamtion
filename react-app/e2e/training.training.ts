/** M15.4 the training app in the browser (its own build and port): the exercise, and no file for SAP on the PC. */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { en } from "../src/i18n/en";

test("the exercise: load data, text file only shown, SAP played, reset", async ({ page }) => {
  const downloads: string[] = [];
  page.on("download", (d) => downloads.push(d.suggestedFilename()));
  await page.goto("/#/parts");
  const banner = page.getByTestId("training-banner");
  await expect(banner).toContainText(en["training.banner"], { timeout: 30_000 });
  await banner.getByRole("button", { name: en["training.load"] }).click();
  await expect(page.getByText(en["training.loaded"])).toBeVisible({ timeout: 30_000 });

  await page.goto("/#/parts/SP-2026-00006");
  await page.getByTestId("part-actions").getByRole("button", { name: en["wf.action.send_back"] }).click();
  await page.getByTestId("part-actions").getByRole("button", { name: en["wf.action.submit"] }).click();
  await page.getByRole("dialog").getByRole("button", { name: en["wf.action.submit"] }).click();
  const shown = page.getByRole("dialog", { name: en["training.file"] });
  await expect(shown.getByRole("textbox")).toHaveValue(/^TRAINING - NOT FOR SAP/);
  expect((await new AxeBuilder({ page }).include("dialog").analyze()).violations).toEqual([]);
  await page.keyboard.press("Escape");

  await page.goto("/#/sap-monitor");
  await expect(page.getByTestId("training-no-script")).toBeVisible();
  await expect(page.getByTestId("get-script")).toHaveCount(0);
  await page.getByTestId("simulate").click();
  await expect(page.getByTestId("run-created")).toBeVisible();
  await expect(page.locator("main")).toContainText("9990001");
  expect(downloads).toEqual([]);

  await banner.getByRole("button", { name: en["training.reset"] }).click();
  await page.getByRole("dialog").getByRole("button", { name: en["training.reset"] }).click();
  await expect(page.getByTestId("run-created")).toHaveCount(0, { timeout: 30_000 });
  for (const p of ["dashboard", "quotes", "settings", "help/training"]) {
    await page.goto(`/#/${p}`);
    await expect(banner).toBeVisible();
  }
  const r = await new AxeBuilder({ page }).analyze();
  expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
});

test("the steps of the exercise in Help work as written", async ({ page }) => {
  page.setDefaultTimeout(10_000);
  await page.goto("/#/parts");
  await page.getByRole("button", { name: en["training.load"] }).click({ timeout: 30_000 });
  await expect(page.getByText(en["training.loaded"])).toBeVisible({ timeout: 30_000 });
  await page
    .getByRole("row", { name: /TR-300/ })
    .getByRole("button", { name: en["board.fill"] })
    .click();
  const table = page.locator(".panel", { hasText: "Fill in: Sample Pneumatics" });
  await table.getByLabel("SAP system").selectOption("C48");
  const goTo = (n: number) => table.getByRole("button", { name: new RegExp(`^Part ${n}:`) }).click();
  for (const n of [4, 5]) {
    await goTo(n);
    await table.getByRole("checkbox", { name: n === 4 ? /Seal kit/ : /Freight/ }).uncheck();
  }
  await goTo(1);
  await table.getByRole("button", { name: "OK", exact: true }).click();
  await table.getByLabel("SAP supplier no.").fill("465520");
  await table.getByLabel("Material group").selectOption("3602");
  const suggested = table.getByRole("button", { name: /\| ECL_/ }).first();
  await suggested.click();
  await table.getByLabel("Use for").first().fill("DSM");
  await table.getByLabel("Country of origin").fill("DE");
  await page.keyboard.press("Tab");
  for (const f of ["manufacturer_no", "material_group", "use_for", "country_origin"])
    await table.locator(`[data-field="${f}"]`).getByRole("button", { name: en["table.same"] }).click();
  for (const n of [2, 3]) {
    await goTo(n);
    const ok = table.getByRole("button", { name: "OK", exact: true });
    if (await ok.count()) await ok.click();
    else await table.getByLabel("Description DE").fill("Steckverschraubung QS-8 G1/8");
    await suggested.click();
  }
  await table.getByRole("button", { name: /Save and get text file \(3\)/ }).click();
  const shown = page.getByRole("dialog", { name: en["training.file"] });
  await expect(shown.getByRole("textbox")).toHaveValue(/Solenoid valve/);
  await page.keyboard.press("Escape");

  await page.goto("/#/sap-monitor");
  await page.getByTestId("simulate").click();
  await expect(page.getByTestId("run-created")).toContainText("2");
  await expect(page.getByTestId("run-failed")).toContainText("1");
  await expect(page.getByTestId("run-toCheck")).toContainText("1");
  await page.getByTestId("new-text-file").click();
  await expect(shown).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByTestId("simulate").click();
  await expect(page.getByTestId("simulate")).toHaveCount(0);
  await page.goto("/#/dashboard/parts");
  await page.getByLabel("SAP system").selectOption("");
  await expect(page.getByTestId("stats-parts-lines")).toContainText("DSM");
});
