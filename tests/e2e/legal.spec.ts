import { expect, test } from "@playwright/test";
import { signIn } from "../helpers/auth";
import { createTestUser, deleteUsersByEmail } from "../helpers/db";

const pages = [
  { path: "/terms", title: "Terms of Service" },
  { path: "/privacy", title: "Privacy Policy" },
  { path: "/refund", title: "Refund Policy" },
];

test.describe("legal pages", () => {
  for (const { path, title } of pages) {
    test(`${path} is public and shows its content`, async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(page).toHaveTitle(new RegExp(title));
      await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
      await expect(page.getByText("Coming soon.")).toBeVisible();
    });
  }

  test("the sign-in page's Terms and Privacy links resolve", async ({ page }) => {
    await page.goto("/auth");
    await page.getByRole("link", { name: "Terms", exact: true }).click();
    await expect(page).toHaveURL(/\/terms$/);
    await expect(page.getByRole("heading", { name: "Terms of Service" })).toBeVisible();

    await page.goto("/auth");
    await page.getByRole("link", { name: "Privacy Policy" }).click();
    await expect(page).toHaveURL(/\/privacy$/);
    await expect(page.getByRole("heading", { name: "Privacy Policy" })).toBeVisible();
  });

  test("the checkout refund link resolves", async ({ page }) => {
    const user = await createTestUser();
    try {
      await signIn(page, user.email);
      await page.goto("/checkout");
      await page.getByRole("link", { name: "Refund Policy" }).click();
      await expect(page).toHaveURL(/\/refund$/);
      await expect(page.getByRole("heading", { name: "Refund Policy" })).toBeVisible();
    } finally {
      await deleteUsersByEmail([user.email]);
    }
  });
});
