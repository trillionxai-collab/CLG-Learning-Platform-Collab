import { expect, test, type Page } from "@playwright/test";
import { signIn } from "../helpers/auth";
import { adminClient, createTestUser, deleteUsersByEmail, uniqueEmail } from "../helpers/db";
import { countMail, waitForCode } from "../helpers/mail";

// These flows only use the local mail catcher; none of them sends WhatsApp.
const created: string[] = [];
test.afterAll(async () => {
  await deleteUsersByEmail(created);
});

async function unverifiedLearner(page: Page) {
  const user = await createTestUser({ emailVerified: false });
  created.push(user.email);
  await signIn(page, user.email, user.password);
  await page.goto("/profile");
  return user;
}

const emailVerifiedAt = async (id: string) =>
  (await adminClient().from("profiles").select("email_verified_at").eq("id", id).single()).data?.email_verified_at;

test.describe("verify email from the profile", () => {
  test("an unverified email is verified with the 6-digit code", async ({ page }) => {
    const user = await unverifiedLearner(page);
    await expect(page.getByText("Unverified", { exact: true })).toBeVisible();

    const before = await countMail(user.email);
    await page.getByRole("button", { name: "Verify email" }).click();
    const dialog = page.getByRole("dialog", { name: "Verify your email" });
    await dialog.getByLabel("Email Verification Code").fill(await waitForCode(user.email, before));
    await dialog.getByRole("button", { name: "Verify Email" }).click();
    await expect(dialog).toBeHidden();

    await expect(page.getByText("Verified", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Verify email" })).toHaveCount(0);
    expect(await emailVerifiedAt(user.id)).not.toBeNull();
  });

  test("a wrong code is refused and the email stays unverified", async ({ page }) => {
    const user = await unverifiedLearner(page);
    await page.getByRole("button", { name: "Verify email" }).click();
    const dialog = page.getByRole("dialog", { name: "Verify your email" });
    await dialog.getByLabel("Email Verification Code").fill("000000");
    await dialog.getByRole("button", { name: "Verify Email" }).click();
    await expect(dialog.getByText("That code is wrong or has expired.")).toBeVisible();
    expect(await emailVerifiedAt(user.id)).toBeNull();
  });
});

test.describe("change an unverified email", () => {
  test("changes to any free address with no code and stays unverified", async ({ page }) => {
    const user = await unverifiedLearner(page);
    const newEmail = uniqueEmail("fixed");
    created.push(newEmail);

    await page.getByRole("button", { name: "Edit Profile" }).click();
    const dialog = page.getByRole("dialog", { name: "Edit Profile" });
    await dialog.getByLabel("Email").fill(newEmail);
    await dialog.getByRole("button", { name: "Save Changes" }).click();
    await expect(dialog).toBeHidden();

    await expect(page.getByText(newEmail, { exact: true })).toBeVisible();
    await expect(page.getByText("Unverified", { exact: true })).toBeVisible();
    expect(await countMail(newEmail)).toBe(0);
    const { data } = await adminClient().from("profiles").select("email, email_verified_at").eq("id", user.id).single();
    expect(data?.email).toBe(newEmail);
    expect(data?.email_verified_at).toBeNull();
  });

  test("refuses an address that belongs to another account", async ({ page }) => {
    await unverifiedLearner(page);
    await page.getByRole("button", { name: "Edit Profile" }).click();
    const dialog = page.getByRole("dialog", { name: "Edit Profile" });
    await dialog.getByLabel("Email").fill("learner@test.local");
    await dialog.getByRole("button", { name: "Save Changes" }).click();
    await expect(dialog.getByText("This email is already registered.")).toBeVisible();
  });
});
