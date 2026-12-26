import { expect, type Page } from "@playwright/test";

/**
 * Opens an address that must not exist for this visitor. The page starts to
 * stream its grey placeholder before the server knows that, so the status is
 * 200 and the "not found" text follows. `secrets` must appear nowhere in what
 * the server sent.
 */
export async function expectNotFound(page: Page, path: string, secrets: string[] = []) {
  const response = await page.goto(path);
  await expect(page.getByText("This page could not be found"), path).toBeVisible();
  const html = (await response?.text()) ?? "";
  for (const secret of secrets) expect(html, `${path} shows ${secret}`).not.toContain(secret);
}
