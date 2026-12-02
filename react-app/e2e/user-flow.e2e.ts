/** M6.4 user test: quote to master list through every role (steps in e2e/user-flow.ts). */
import { expect, test } from "@playwright/test";
import { quoteToMasterList } from "./user-flow";

test("quote to master list, every role", async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  expect(await quoteToMasterList(page)).toMatch(/^SP-2026-\d{5}$/);
  expect(errors).toEqual([]);
});
