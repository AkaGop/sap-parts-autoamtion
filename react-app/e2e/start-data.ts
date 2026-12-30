/** The start data of the app plus the test users, with the setting "After the PDF: Fill in Excel". */
import { test as base } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { TEST_USERS } from "../tests/sample/test-users";
import type { SeedFile } from "../src/seed/seed-format";

export const FILL_IN_EXCEL = { key: "workflow.fillIn", value: "EXCEL" };

export const test = base.extend({
  page: async ({ page }, provide) => {
    const file = resolve(import.meta.dirname, "../public/seed/seed.json");
    const seed = JSON.parse(readFileSync(file, "utf8")) as SeedFile;
    const body = JSON.stringify({
      ...seed,
      entities: { ...seed.entities, users: TEST_USERS, settings: [FILL_IN_EXCEL] },
    });
    await page.route("**/seed/seed.json", (route) =>
      route.fulfill({ contentType: "application/json", body }),
    );
    await provide(page);
  },
});
