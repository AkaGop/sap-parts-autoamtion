/** The start data of the app with the setting "After the PDF: Fill in Excel", for the tests of the Excel way. */
import { test as base } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { SeedFile } from "../src/seed/seed-format";

export const FILL_IN_EXCEL = { key: "workflow.fillIn", value: "EXCEL" };

export const test = base.extend({
  page: async ({ page }, provide) => {
    const file = resolve(import.meta.dirname, "../public/seed/seed.json");
    const seed = JSON.parse(readFileSync(file, "utf8")) as SeedFile;
    const body = JSON.stringify({ ...seed, entities: { ...seed.entities, settings: [FILL_IN_EXCEL] } });
    await page.route("**/seed/seed.json", (route) =>
      route.fulfill({ contentType: "application/json", body }),
    );
    await provide(page);
  },
});
