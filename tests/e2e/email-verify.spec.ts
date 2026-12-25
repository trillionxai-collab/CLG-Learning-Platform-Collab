import { expect, test, type Page } from "@playwright/test";
import { signIn } from "../helpers/auth";
import { adminClient, createTestUser, deleteUsersByEmail, uniqueEmail, uniquePhone } from "../helpers/db";
import { countMail, waitForCode } from "../helpers/mail";
import { countWhatsApp, waitForWhatsAppCode } from "../helpers/whatsapp";

// Emails go to the local mail catcher and WhatsApp codes to the local mock.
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

const LOST_EMAIL = "I can't access my old email";

async function verifiedLearner(page: Page) {
  const user = await createTestUser();
  created.push(user.email);
  await signIn(page, user.email, user.password);
  await page.goto("/profile");
  return user;
}

async function openEditProfile(page: Page) {
  await page.getByRole("button", { name: "Edit Profile" }).click();
  return page.getByRole("dialog", { name: "Edit Profile" });
}

test.describe("lost access to the old email", () => {
  test("password and a WhatsApp code move the account to a new email", async ({ page }) => {
    const user = await verifiedLearner(page);
    const newEmail = uniqueEmail("recovered");
    created.push(newEmail);

    const dialog = await openEditProfile(page);
    await dialog.getByRole("button", { name: LOST_EMAIL }).click();
    await dialog.getByLabel("New Email").fill(newEmail);
    await dialog.getByLabel("Current Password").fill(user.password);
    const sent = await countWhatsApp(user.phone);
    await dialog.getByRole("button", { name: "Send WhatsApp Code" }).click();
    await dialog.getByLabel(/Code sent on WhatsApp/).fill(await waitForWhatsAppCode(user.phone, sent));
    await dialog.getByRole("button", { name: "Change Email" }).click();
    await expect(dialog).toBeHidden();

    await expect(page.getByText(newEmail, { exact: true })).toBeVisible();
    await expect(page.getByText("Unverified", { exact: true })).toBeVisible();
    expect(await countMail(user.email)).toBe(0);
    expect(await emailVerifiedAt(user.id)).toBeNull();

    // The session still works for the next steps: verify the new address...
    await page.getByRole("button", { name: "Verify email" }).click();
    const verify = page.getByRole("dialog", { name: "Verify your email" });
    await verify.getByLabel("Email Verification Code").fill(await waitForCode(newEmail));
    await verify.getByRole("button", { name: "Verify Email" }).click();
    await expect(verify).toBeHidden();
    await expect(page.getByText("Verified", { exact: true })).toBeVisible();

    // ...and change the mobile, which checks the password against the new address.
    const next = uniquePhone();
    const again = await openEditProfile(page);
    await again.getByLabel("Mobile Number").fill(next.typed);
    await again.getByLabel("Current Password").fill(user.password);
    await again.getByRole("button", { name: "Save Changes" }).click();
    await expect(again.getByText("Confirm your new mobile")).toBeVisible();
  });

  test("a wrong password sends no code", async ({ page }) => {
    const user = await verifiedLearner(page);
    const dialog = await openEditProfile(page);
    await dialog.getByRole("button", { name: LOST_EMAIL }).click();
    await dialog.getByLabel("New Email").fill(uniqueEmail("never"));
    await dialog.getByLabel("Current Password").fill("not-the-password");
    await dialog.getByRole("button", { name: "Send WhatsApp Code" }).click();
    await expect(dialog.getByText("Incorrect password.")).toBeVisible();
    expect(await countWhatsApp(user.phone)).toBe(0);
  });

  test("is also offered when the old address's code is asked for", async ({ page }) => {
    await verifiedLearner(page);
    const newEmail = uniqueEmail("stuck");
    created.push(newEmail);
    const dialog = await openEditProfile(page);
    await dialog.getByLabel("Email").fill(newEmail);
    await dialog.getByRole("button", { name: "Save Changes" }).click();
    await expect(dialog.getByText("Confirm your new email")).toBeVisible();

    await dialog.getByRole("button", { name: LOST_EMAIL }).click();
    await expect(dialog.getByLabel("New Email")).toHaveValue(newEmail);
  });

  test("is not offered for an unverified email, which changes freely", async ({ page }) => {
    await unverifiedLearner(page);
    const dialog = await openEditProfile(page);
    await expect(dialog.getByLabel("Email")).toBeVisible();
    await expect(dialog.getByRole("button", { name: LOST_EMAIL })).toHaveCount(0);
  });
});
