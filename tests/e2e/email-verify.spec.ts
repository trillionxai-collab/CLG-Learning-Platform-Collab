import { expect, test, type Page } from "@playwright/test";
import { signIn } from "../helpers/auth";
import { adminClient, createTestUser, deleteUsersByEmail, uniqueEmail, uniquePhone } from "../helpers/db";
import { countMail, waitForCode, waitForMail } from "../helpers/mail";
import { openPage } from "../helpers/open-page";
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
  await openPage(page, "/profile/contact");
  return user;
}

const verifyButton = (page: Page) => page.getByRole("button", { name: "Verify", exact: true });
const SAVED = "Your changes are saved.";

const emailVerifiedAt = async (id: string) =>
  (await adminClient().from("profiles").select("email_verified_at").eq("id", id).single()).data?.email_verified_at;

test.describe("verify email from the profile", () => {
  test("You reminds about an unverified email until it is verified with the 6-digit code", async ({ page }) => {
    const user = await unverifiedLearner(page);
    await openPage(page, "/profile");
    const reminder = page.getByText("Your email isn't verified yet");
    await expect(reminder).toBeVisible();

    const before = await countMail(user.email);
    await verifyButton(page).click();
    const dialog = page.getByRole("dialog", { name: "Verify your email" });
    await dialog.getByLabel("Email Verification Code").fill(await waitForCode(user.email, before));
    await dialog.getByRole("button", { name: "Verify Email" }).click();
    await expect(dialog).toBeHidden();

    await expect(reminder).toHaveCount(0);
    await expect(verifyButton(page)).toHaveCount(0);
    expect(await emailVerifiedAt(user.id)).not.toBeNull();
    await page.goto("/profile/contact");
    await expect(page.getByText("Verified", { exact: true })).toBeVisible();
  });

  test("a wrong code is refused and the email stays unverified", async ({ page }) => {
    const user = await unverifiedLearner(page);
    await verifyButton(page).click();
    const dialog = page.getByRole("dialog", { name: "Verify your email" });
    await dialog.getByLabel("Email Verification Code").fill("000000");
    await dialog.getByRole("button", { name: "Verify Email" }).click();
    await expect(dialog.getByText("That code is wrong or has expired.")).toBeVisible();
    expect(await emailVerifiedAt(user.id)).toBeNull();
  });
});

test.describe("change an unverified email", () => {
  test("needs the WhatsApp code sent to the account's mobile, and stays unverified", async ({ page }) => {
    const user = await unverifiedLearner(page);
    const newEmail = uniqueEmail("fixed");
    created.push(newEmail);
    const savedEmail = async () =>
      (await adminClient().from("profiles").select("email").eq("id", user.id).single()).data?.email;

    const form = page.getByRole("main");
    await form.getByLabel("Email").fill(newEmail);
    const sent = await countWhatsApp(user.phone);
    await form.getByRole("button", { name: "Save" }).click();
    const code = await waitForWhatsAppCode(user.phone, sent);

    await form.getByLabel(/Code sent on WhatsApp/).fill(code === "0000" ? "1111" : "0000");
    await form.getByRole("button", { name: "Change Email" }).click();
    await expect(form.getByText("That code is wrong or has expired.")).toBeVisible();
    expect(await savedEmail()).toBe(user.email);

    await form.getByLabel(/Code sent on WhatsApp/).fill(code);
    await form.getByRole("button", { name: "Change Email" }).click();
    await expect(form.getByText(SAVED)).toBeVisible();
    await expect(form.getByLabel("Email")).toHaveValue(newEmail);
    await expect(page.getByText("Unverified", { exact: true })).toBeVisible();
    expect(await savedEmail()).toBe(newEmail);
    // Nobody proved the old address, so it may be a stranger's: it gets nothing.
    expect(await countMail(user.email)).toBe(0);
    expect(await emailVerifiedAt(user.id)).toBeNull();
  });

  test("a new mobile and a new email in one go: the second code goes to the new mobile", async ({ page }) => {
    const user = await unverifiedLearner(page);
    const newEmail = uniqueEmail("both");
    created.push(newEmail);
    const next = uniquePhone();

    const form = page.getByRole("main");
    await form.getByLabel("Mobile Number").fill(next.typed);
    await form.getByLabel("Current Password").fill(user.password);
    await form.getByLabel("Email").fill(newEmail);
    await form.getByRole("button", { name: "Save" }).click();
    const field = form.getByLabel(`Code sent on WhatsApp to +91 ${next.typed}`);
    await field.fill(await waitForWhatsAppCode(next.e164));
    const sent = await countWhatsApp(next.e164);
    await form.getByRole("button", { name: "Confirm Mobile" }).click();

    await expect(form.getByRole("button", { name: "Change Email" })).toBeVisible();
    await expect(field).toHaveValue("");
    await field.fill(await waitForWhatsAppCode(next.e164, sent));
    await form.getByRole("button", { name: "Change Email" }).click();
    await expect(form.getByText(SAVED)).toBeVisible();
    const { data } = await adminClient().from("profiles").select("email, phone").eq("id", user.id).single();
    expect(data).toEqual({ email: newEmail, phone: next.e164 });
  });

  test("going back from the code step returns to the form with the new email kept", async ({ page }) => {
    await unverifiedLearner(page);
    const newEmail = uniqueEmail("back");
    created.push(newEmail);
    const form = page.getByRole("main");
    await form.getByLabel("Email").fill(newEmail);
    await form.getByRole("button", { name: "Save" }).click();
    await expect(form.getByLabel(/Code sent on WhatsApp/)).toBeVisible();
    await form.getByRole("button", { name: "Back" }).click();
    await expect(form.getByLabel("Email")).toHaveValue(newEmail);
    await expect(form.getByRole("button", { name: "Save" })).toBeVisible();
  });

  test("refuses an address that belongs to another account", async ({ page }) => {
    await unverifiedLearner(page);
    const form = page.getByRole("main");
    await form.getByLabel("Email").fill("learner@test.local");
    await form.getByRole("button", { name: "Save" }).click();
    await expect(form.getByText("This email is already registered.")).toBeVisible();
  });
});

const LOST_EMAIL = "I can't access my old email";

async function verifiedLearner(page: Page) {
  const user = await createTestUser();
  created.push(user.email);
  await signIn(page, user.email, user.password);
  await openPage(page, "/profile/contact");
  return user;
}

test.describe("lost access to the old email", () => {
  test("a WhatsApp code alone moves the account to a new email", async ({ page }) => {
    const user = await verifiedLearner(page);
    const newEmail = uniqueEmail("recovered");
    created.push(newEmail);

    const form = page.getByRole("main");
    await form.getByRole("button", { name: LOST_EMAIL }).click();
    await form.getByLabel("New Email").fill(newEmail);
    await expect(form.getByLabel("Current Password")).toHaveCount(0);
    const sent = await countWhatsApp(user.phone);
    await form.getByRole("button", { name: "Send WhatsApp Code" }).click();
    await form.getByLabel(/Code sent on WhatsApp/).fill(await waitForWhatsAppCode(user.phone, sent));
    await form.getByRole("button", { name: "Change Email" }).click();
    await expect(form.getByText(SAVED)).toBeVisible();

    await expect(form.getByLabel("Email")).toHaveValue(newEmail);
    await expect(page.getByText("Unverified", { exact: true })).toBeVisible();
    const notice = await waitForMail(user.email, "Your Cannalogic email address was changed");
    expect(notice).not.toContain(newEmail);
    expect(await countMail(user.email)).toBe(1);
    expect(await emailVerifiedAt(user.id)).toBeNull();

    // The session still works for the next steps: verify the new address...
    await verifyButton(page).click();
    const verify = page.getByRole("dialog", { name: "Verify your email" });
    await verify.getByLabel("Email Verification Code").fill(await waitForCode(newEmail));
    await verify.getByRole("button", { name: "Verify Email" }).click();
    await expect(verify).toBeHidden();
    await expect(page.getByText("Verified", { exact: true })).toBeVisible();

    // ...and change the mobile, which checks the password against the new address.
    const next = uniquePhone();
    await form.getByLabel("Mobile Number").fill(next.typed);
    await form.getByLabel("Current Password").fill(user.password);
    await form.getByRole("button", { name: "Save" }).click();
    await expect(form.getByText("Confirm your new mobile")).toBeVisible();
  });

  test("is also offered when the old address's code is asked for", async ({ page }) => {
    await verifiedLearner(page);
    const newEmail = uniqueEmail("stuck");
    created.push(newEmail);
    const form = page.getByRole("main");
    await form.getByLabel("Email").fill(newEmail);
    await form.getByRole("button", { name: "Save" }).click();
    await expect(form.getByText("Confirm your new email")).toBeVisible();

    await form.getByRole("button", { name: LOST_EMAIL }).click();
    await expect(form.getByLabel("New Email")).toHaveValue(newEmail);
  });

  test("is not offered for an unverified email, which needs no old address", async ({ page }) => {
    await unverifiedLearner(page);
    const form = page.getByRole("main");
    await expect(form.getByLabel("Email")).toBeVisible();
    await expect(form.getByRole("button", { name: LOST_EMAIL })).toHaveCount(0);
  });
});
