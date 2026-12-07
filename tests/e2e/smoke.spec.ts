import { expect, test } from "@playwright/test";

test("/auth responds with 200", async ({ page }) => {
  const response = await page.goto("/auth");
  expect(response?.status()).toBe(200);
});
