import type { Page } from "@playwright/test";

/** Answers the app's "Please confirm" dialog (ui/Confirm.tsx) with its action button. */
export async function confirmWith(page: Page, action: string) {
  await page
    .getByRole("dialog", { name: "Please confirm" })
    .getByRole("button", { name: action, exact: true })
    .click();
}
