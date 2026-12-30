import type { Page } from "@playwright/test";

/** Go on as another test user (tests/sample/test-users.ts); the page is loaded again. */
export async function actAs(page: Page, email: string) {
  await page.evaluate((e) => sessionStorage.setItem("sap.actAs", e), email);
  await page.reload();
}
