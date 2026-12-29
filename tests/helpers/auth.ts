import { expect, type Page } from "@playwright/test";

/** Signs in through the UI and waits for the redirect away from /auth. */
export async function signIn(page: Page, identifier: string, password = "password123") {
  await page.goto("/auth?tab=login");
  await page.getByLabel("Email or Mobile Number").fill(identifier);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Login", exact: true }).click();
  await expect(page).not.toHaveURL(/\/auth/);
}
