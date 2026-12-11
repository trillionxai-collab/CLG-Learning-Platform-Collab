import { expect, test, type Page } from "@playwright/test";
import {
  adminClient,
  createTestUser,
  deleteUsersByEmail,
  uniqueEmail,
  uniquePhone,
} from "../helpers/db";
import { clearMail, countMail, waitForCode } from "../helpers/mail";
import { countWhatsApp, waitForWhatsAppCode } from "../helpers/whatsapp";

type Phone = { typed: string; e164: string };

// Every user a test creates is deleted afterwards, so the suite can be re-run
// and never changes the seed users.
const created: string[] = [];
test.afterAll(async () => {
  await deleteUsersByEmail(created);
});

async function signIn(page: Page, identifier: string, password: string) {
  await page.goto("/auth");
  await page.getByLabel("Email or Mobile Number").fill(identifier);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
}

async function startSignUp(page: Page, phone: string, email: string) {
  await page.goto("/auth");
  await page.getByRole("tab", { name: "Sign Up" }).click();
  await page.getByLabel("Mobile Number").fill(phone);
  await page.getByLabel("Email Address").fill(email);
  await page.getByRole("button", { name: "Send Verification Code" }).click();
}

/** Sign-up tab → 0c with the WhatsApp and email codes verified → Continue to 0d. */
async function signUpToComplete(page: Page, phone: Phone, email: string) {
  const mailBefore = await countMail(email);
  const whatsappBefore = await countWhatsApp(phone.e164);
  await startSignUp(page, phone.typed, email);
  await expect(page).toHaveURL(/\/auth\/verify/);
  await expect(page.getByText(`Email to ${email}`)).toBeVisible();

  await page
    .getByLabel("WhatsApp Verification Code", { exact: true })
    .fill(await waitForWhatsAppCode(phone.e164, whatsappBefore));
  await page.getByRole("button", { name: "Verify WhatsApp Verification Code" }).click();
  await expect(page.getByRole("button", { name: "Verify WhatsApp Verification Code" })).toHaveText("Verified");

  await page
    .getByLabel("Email Verification Code", { exact: true })
    .fill(await waitForCode(email, mailBefore));
  await page.getByRole("button", { name: "Verify Email Verification Code" }).click();
  await expect(page.getByRole("button", { name: "Verify Email Verification Code" })).toHaveText("Verified");

  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/auth\/complete/);
}

async function finishSignUp(page: Page, name: string, password: string) {
  await page.getByLabel("Full Name").fill(name);
  await page.getByLabel("Create Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create Free Account" }).click();
}

const discover = (page: Page) => page.getByRole("heading", { name: "Discover" });

test.describe("sign-up", () => {
  test("mobile + email → WhatsApp and email codes → name and password → Discover", async ({ page }) => {
    const email = uniqueEmail("new");
    const phone = uniquePhone();
    created.push(email);

    await signUpToComplete(page, phone, email);
    await finishSignUp(page, "Test Learner", "password123");

    await expect(page).toHaveURL("/");
    await expect(discover(page)).toBeVisible();

    const { data } = await adminClient()
      .from("profiles")
      .select("phone, full_name, signup_completed_at")
      .eq("email", email)
      .single();
    expect(data?.phone).toBe(phone.e164);
    expect(data?.full_name).toBe("Test Learner");
    expect(data?.signup_completed_at).not.toBeNull();
  });

  test("a registered mobile is refused and no code is sent", async ({ page }) => {
    const email = uniqueEmail("dup");
    const whatsappBefore = await countWhatsApp("+919000000002");
    await startSignUp(page, "90000 00002", email);
    await expect(
      page.getByText("This mobile number is already registered. Sign in instead."),
    ).toBeVisible();
    await expect(page).toHaveURL("/auth");
    expect(await countMail(email)).toBe(0);
    expect(await countWhatsApp("+919000000002")).toBe(whatsappBefore);
  });

  test("Continue waits for both codes, and a wrong WhatsApp code is refused", async ({ page }) => {
    const email = uniqueEmail("both");
    const phone = uniquePhone();
    created.push(email);
    const mailBefore = await countMail(email);
    await startSignUp(page, phone.typed, email);
    await expect(page.getByText(`WhatsApp to +91 ${phone.typed}`)).toBeVisible();

    const otp = await waitForWhatsAppCode(phone.e164);
    await page
      .getByLabel("WhatsApp Verification Code", { exact: true })
      .fill(otp === "0000" ? "1111" : "0000");
    await page.getByRole("button", { name: "Verify WhatsApp Verification Code" }).click();
    await expect(page.getByText("That code is wrong or has expired.")).toBeVisible();

    await page.getByLabel("Email Verification Code", { exact: true }).fill(await waitForCode(email, mailBefore));
    await page.getByRole("button", { name: "Verify Email Verification Code" }).click();
    await expect(page.getByRole("button", { name: "Verify Email Verification Code" })).toHaveText("Verified");
    await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();

    await page.getByLabel("WhatsApp Verification Code", { exact: true }).fill(otp);
    await page.getByRole("button", { name: "Verify WhatsApp Verification Code" }).click();
    await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();
  });

  test("a registered email is refused and no email is sent", async ({ page }) => {
    await clearMail("learner@test.local");
    await startSignUp(page, uniquePhone().typed, "learner@test.local");
    await expect(
      page.getByText("This email is already registered. Sign in instead."),
    ).toBeVisible();
    await expect(page).toHaveURL("/auth");
    expect(await countMail("learner@test.local")).toBe(0);
  });

  test("an abandoned sign-up can be run again and finished", async ({ page, context }) => {
    const email = uniqueEmail("abandoned");
    const phone = uniquePhone();
    created.push(email);

    // Verify the email, then quit before 0d.
    await signUpToComplete(page, phone, email);
    await context.clearCookies();

    // Not a duplicate: signup_completed_at is still null.
    await signUpToComplete(page, phone, email);
    await finishSignUp(page, "Second Try", "password123");
    await expect(page).toHaveURL("/");
    await expect(discover(page)).toBeVisible();

    const { data } = await adminClient()
      .from("profiles")
      .select("phone")
      .eq("email", email)
      .single();
    expect(data?.phone).toBe(phone.e164);
  });

  test("password rules on 0d", async ({ page }) => {
    const email = uniqueEmail("pw");
    created.push(email);
    await signUpToComplete(page, uniquePhone(), email);

    await page.getByLabel("Full Name").fill("Short Password");
    await page.getByLabel("Create Password", { exact: true }).fill("short");
    await page.getByLabel("Confirm Password", { exact: true }).fill("short");
    await page.getByRole("button", { name: "Create Free Account" }).click();
    await expect(page.getByText("At least 8 characters", { exact: true })).toBeVisible();

    await page.getByLabel("Create Password", { exact: true }).fill("password123");
    await page.getByLabel("Confirm Password", { exact: true }).fill("password124");
    await page.getByRole("button", { name: "Create Free Account" }).click();
    await expect(page.getByText("Passwords do not match")).toBeVisible();
    await expect(page).toHaveURL(/\/auth\/complete/);
  });
});

test.describe("sign-in", () => {
  test("with email", async ({ page }) => {
    await signIn(page, "learner@test.local", "password123");
    await expect(page).toHaveURL("/");
    await expect(discover(page)).toBeVisible();
  });

  test("with mobile", async ({ page }) => {
    await signIn(page, "+91 90000 00002", "password123");
    await expect(page).toHaveURL("/");
    await expect(discover(page)).toBeVisible();
  });

  test("wrong password and unknown mobile show the same error", async ({ page }) => {
    await signIn(page, "learner@test.local", "wrong-password");
    await expect(page.getByText("Incorrect email/mobile or password.")).toBeVisible();
    await expect(page).toHaveURL("/auth");

    await signIn(page, uniquePhone().typed, "password123");
    await expect(page.getByText("Incorrect email/mobile or password.")).toBeVisible();
    await expect(page).toHaveURL("/auth");
  });
});

test.describe("forgot password", () => {
  test("email code → new password → sign in with it", async ({ page }) => {
    const user = await createTestUser();
    created.push(user.email);

    await page.goto("/auth");
    await page.getByRole("link", { name: "Forgot password?" }).click();
    await expect(page).toHaveURL("/auth/forgot");
    await page.getByLabel("Registered Email or Mobile Number").fill(user.email);
    await page.getByRole("button", { name: "Send Code" }).click();
    const code = await waitForCode(user.email);
    await page.getByLabel("Enter 6-digit code").fill(code);
    await page.getByRole("button", { name: "Verify Code" }).click();

    await page.getByLabel("New Password", { exact: true }).fill("newpass123");
    await page.getByLabel("Confirm New Password", { exact: true }).fill("newpass123");
    await page.getByRole("button", { name: "Reset Password" }).click();
    await expect(page).toHaveURL("/auth");

    await signIn(page, user.email, "newpass123");
    await expect(page).toHaveURL("/");
    await expect(discover(page)).toBeVisible();
  });

  test("WhatsApp code → new password → sign in with it", async ({ page }) => {
    const user = await createTestUser();
    created.push(user.email);
    const typed = user.phone.replace(/^\+91(\d{5})(\d{5})$/, "$1 $2");

    await page.goto("/auth/forgot");
    await page.getByLabel("Registered Email or Mobile Number").fill(typed);
    await page.getByRole("button", { name: "Send Code" }).click();
    await expect(page.getByText(`Code sent on WhatsApp to ${typed}`)).toBeVisible();
    await page.getByLabel("Enter 4-digit code").fill(await waitForWhatsAppCode(user.phone));
    await page.getByRole("button", { name: "Verify Code" }).click();

    await page.getByLabel("New Password", { exact: true }).fill("newpass123");
    await page.getByLabel("Confirm New Password", { exact: true }).fill("newpass123");
    await page.getByRole("button", { name: "Reset Password" }).click();
    await expect(page).toHaveURL("/auth");

    await signIn(page, typed, "newpass123");
    await expect(page).toHaveURL("/");
    await expect(discover(page)).toBeVisible();
  });

  test("unknown email and unknown mobile", async ({ page }) => {
    await page.goto("/auth/forgot");
    await page.getByLabel("Registered Email or Mobile Number").fill(uniqueEmail("nobody"));
    await page.getByRole("button", { name: "Send Code" }).click();
    await expect(page.getByText("No account found for this email.")).toBeVisible();

    await page.getByLabel("Registered Email or Mobile Number").fill(uniquePhone().typed);
    await page.getByRole("button", { name: "Send Code" }).click();
    await expect(page.getByText("No account found for this mobile number.")).toBeVisible();
  });
});

test.describe("guards", () => {
  test("signed out: /my-courses → /auth", async ({ page }) => {
    await page.goto("/my-courses");
    await expect(page).toHaveURL("/auth");
  });

  test("learner: /admin → /", async ({ page }) => {
    await signIn(page, "learner@test.local", "password123");
    await expect(page).toHaveURL("/");
    await page.goto("/admin");
    await expect(page).toHaveURL("/");
  });

  test("signed-in learner on /auth → /", async ({ page }) => {
    await signIn(page, "learner@test.local", "password123");
    await expect(page).toHaveURL("/");
    await page.goto("/auth");
    await expect(page).toHaveURL("/");
  });

  test("verified but incomplete: / → /auth/complete", async ({ page }) => {
    const user = await createTestUser({ complete: false });
    created.push(user.email);
    await signIn(page, user.email, user.password);
    await expect(page).toHaveURL("/auth/complete");
    await page.goto("/");
    await expect(page).toHaveURL("/auth/complete");
  });
});
