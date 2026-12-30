/**
 * M6.2 quality pass: every page in every theme without serious / critical axe findings, keyboard use,
 * the unknown-page state.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./sample-data";
import { en } from "../src/i18n/en";

const REF = [
  "classes",
  "materialGroups",
  "suppliers",
  "supplierAliases",
  "glossary",
  "toolLines",
  "charMap",
  "exchangeRates",
  "machineNames",
];
const SETTINGS = ["general", "sapProfile", "roles", "users", "audit", "data"];
export const PAGES = [
  "dashboard",
  "quotes",
  "parts",
  "parts/SP-2026-00001",
  "quotes/Q-2026-00001",
  "sap-monitor",
  "sap-monitor/check",
  "sap/SP-2026-00006",
  "master-list",
  "help",
  ...["summary", "money", "suppliers", "risks", "missing", "work"].map((s) => `dashboard/${s}`),
  ...REF.map((r) => `settings/reference/${r}`),
  ...SETTINGS.map((s) => `settings/${s}`),
];

for (const theme of ["light", "dark", "copper", "hc"]) {
  test(`no serious accessibility findings on any page (${theme})`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
    const found: string[] = [];
    for (const p of PAGES) {
      await page.goto(`/#/${p}`);
      await expect(page.locator("main h1")).toBeVisible({ timeout: 30_000 });
      await expect(page.getByText(en["common.loading"], { exact: true })).toHaveCount(0);
      // a page that still fades in has the colours of half of it
      await page.evaluate(async () => {
        const fades = document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity);
        await Promise.allSettled(fades.map((a) => a.finished));
      });
      const r = await new AxeBuilder({ page }).analyze();
      for (const v of r.violations)
        if (v.impact === "serious" || v.impact === "critical")
          found.push(`${p}: ${v.id} (${v.nodes.length}) ${v.nodes[0]?.target.join(" ")}`);
    }
    expect(found).toEqual([]);
  });
}
