import { expect, test, type Page } from "@playwright/test";
import {
  adminClient,
  createTestUser,
  deleteUsersByEmail,
  uniqueEmail,
  uniquePhone,
} from "../helpers/db";
import { countMail, waitForCode } from "../helpers/mail";
import { countWhatsApp, waitForWhatsAppCode } from "../helpers/whatsapp";

type Phone = { typed: string; e164: string };

// Every user a test creates is deleted afterwards, so the suite can be re-run
// and never changes the seed users.
const created: string[] = [];
test.afterAll(async () => {
  await deleteUsersByEmail(created);
});

async function signIn(page: Page, identifier: string, password: string) {
  await page.goto("/auth?tab=login");
  await page.getByLabel("Email or Mobile Number").fill(identifier);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Login", exact: true }).click();
}

type Details = { name: string; email: string; password: string };

const MOBILE_TAKEN = "This mobile number is already registered. Please log in instead.";
const EMAIL_TAKEN = "This email is already registered. Please log in instead.";

function details(prefix: string): Details {
  return { name: "Test Learner", email: uniqueEmail(prefix), password: "password123" };
}

/** The page opens on Register → name, email, password → Continue. */
async function fillDetails(page: Page, d: Details) {
  await page.goto("/auth");
  await page.getByLabel("Full Name").fill(d.name);
  await page.getByLabel("Email Address").fill(d.email);
  await page.getByLabel("Password", { exact: true }).fill(d.password);
  await page.getByRole("button", { name: "Continue" }).click();
}

async function sendCode(page: Page, phone: Phone) {
  await page.getByLabel("Mobile Number", { exact: true }).fill(phone.typed);
  await page.getByRole("button", { name: "Send Verification" }).click();
}

const codeField = (page: Page) => page.getByLabel("WhatsApp Verification Code", { exact: true });

/** The whole page up to the code step: details, Continue, mobile, Send Verification. */
async function signUpToCode(page: Page, d: Details, phone: Phone) {
  await fillDetails(page, d);
  await sendCode(page, phone);
  await expect(codeField(page)).toBeVisible();
}

async function submitCode(page: Page, code: string) {
  await codeField(page).fill(code);
  await page.getByRole("button", { name: "Verify & Create Account" }).click();
}

const discover = (page: Page) => page.getByRole("heading", { name: "Discover" });

test.describe("sign-up", () => {
  test("name, email, password, mobile, WhatsApp code → account → Discover", async ({ page }) => {
    const d = details("new");
    const phone = uniquePhone();
    created.push(d.email);

    await signUpToCode(page, d, phone);
    await submitCode(page, await waitForWhatsAppCode(phone.e164));

    await expect(page).toHaveURL("/");
    await expect(discover(page)).toBeVisible();

    const { data } = await adminClient()
      .from("profiles")
      .select("phone, full_name, signup_completed_at, email_verified_at")
      .eq("email", d.email)
      .single();
    expect(data?.phone).toBe(phone.e164);
    expect(data?.full_name).toBe("Test Learner");
    expect(data?.signup_completed_at).not.toBeNull();
    expect(data?.email_verified_at).toBeNull();
    expect(await countMail(d.email)).toBe(0);
  });

  test("leaving before the code creates nothing, and the same email can sign up again", async ({ page, context }) => {
    const d = details("abandoned");
    created.push(d.email);

    await signUpToCode(page, d, uniquePhone());
    const { data } = await adminClient().from("profiles").select("id").eq("email", d.email).maybeSingle();
    expect(data).toBeNull();
    await context.clearCookies();

    const phone = uniquePhone();
    await signUpToCode(page, d, phone);
    await submitCode(page, await waitForWhatsAppCode(phone.e164));
    await expect(page).toHaveURL("/");
  });

  test("a registered mobile is refused at Send Verification and no code is sent", async ({ page }) => {
    const before = await countWhatsApp("+919000000002");
    await fillDetails(page, details("dup"));
    await sendCode(page, { typed: "90000 00002", e164: "+919000000002" });
    await expect(page.getByText(MOBILE_TAKEN)).toBeVisible();
    await expect(codeField(page)).toHaveCount(0);
    expect(await countWhatsApp("+919000000002")).toBe(before);
  });

  test("a registered email is refused at Send Verification and no code is sent", async ({ page }) => {
    const phone = uniquePhone();
    await fillDetails(page, { ...details("dup"), email: "learner@test.local" });
    await sendCode(page, phone);
    await expect(page.getByText(EMAIL_TAKEN)).toBeVisible();
    await expect(codeField(page)).toHaveCount(0);
    expect(await countWhatsApp(phone.e164)).toBe(0);
  });

  test("an email in capitals counts as the registered one", async ({ page }) => {
    await fillDetails(page, { ...details("dup"), email: " Learner@Test.LOCAL " });
    await sendCode(page, uniquePhone());
    await expect(page.getByText(EMAIL_TAKEN)).toBeVisible();
  });

  test("a wrong WhatsApp code is refused and no account exists", async ({ page }) => {
    const d = details("wrong");
    const phone = uniquePhone();
    created.push(d.email);
    await signUpToCode(page, d, phone);
    const otp = await waitForWhatsAppCode(phone.e164);
    await submitCode(page, otp === "0000" ? "1111" : "0000");
    await expect(page.getByText("That code is wrong or has expired.")).toBeVisible();
    await expect(page).toHaveURL("/auth");
    const { data } = await adminClient().from("profiles").select("id").eq("email", d.email).maybeSingle();
    expect(data).toBeNull();
  });

  test("editing the mobile after sending clears the code step", async ({ page }) => {
    await signUpToCode(page, details("edit"), uniquePhone());
    await page.getByLabel("Mobile Number", { exact: true }).fill(uniquePhone().typed);
    await expect(codeField(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Send Verification" })).toBeVisible();
  });

  test("an unfinished old account with the same email is replaced", async ({ page, context }) => {
    const stale = await createTestUser({ complete: false });
    created.push(stale.email);
    const phone = uniquePhone();
    const d = { name: "Second Try", email: stale.email, password: "freshpass123" };

    await signUpToCode(page, d, phone);
    await submitCode(page, await waitForWhatsAppCode(phone.e164));
    await expect(page).toHaveURL("/");

    await context.clearCookies();
    await signIn(page, stale.email, "freshpass123");
    await expect(page).toHaveURL("/");
    await expect(discover(page)).toBeVisible();
  });

  test("password rules apply at Continue", async ({ page }) => {
    await fillDetails(page, { ...details("pw"), password: "short" });
    await expect(page.getByText("At least 8 characters", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Mobile Number", { exact: true })).toHaveCount(0);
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
    await expect(page).toHaveURL("/auth?tab=login");

    await signIn(page, uniquePhone().typed, "password123");
    await expect(page.getByText("Incorrect email/mobile or password.")).toBeVisible();
    await expect(page).toHaveURL("/auth?tab=login");
  });
});

test.describe("forgot password", () => {
  test("email code → new password → sign in with it", async ({ page }) => {
    const user = await createTestUser();
    created.push(user.email);

    await page.goto("/auth?tab=login");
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
    await expect(page).toHaveURL("/auth?tab=login");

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
    await expect(page).toHaveURL("/auth?tab=login");

    await signIn(page, typed, "newpass123");
    await expect(page).toHaveURL("/");
    await expect(discover(page)).toBeVisible();
  });

  test("an unverified email is told to use the mobile and gets no code", async ({ page }) => {
    const user = await createTestUser({ emailVerified: false });
    created.push(user.email);
    const before = await countMail(user.email);

    await page.goto("/auth/forgot");
    await page.getByLabel("Registered Email or Mobile Number").fill(user.email);
    await page.getByRole("button", { name: "Send Code" }).click();
    await expect(page.getByText("This email isn't verified. Use your mobile number to reset.")).toBeVisible();
    expect(await countMail(user.email)).toBe(before);
  });

  test("Back to Login opens the Login tab", async ({ page }) => {
    await page.goto("/auth/forgot");
    await page.getByRole("link", { name: "Back to Login" }).click();
    await expect(page).toHaveURL("/auth?tab=login");
    await expect(page.getByRole("tab", { name: "Login" })).toHaveAttribute("aria-selected", "true");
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
    await expect(page.getByRole("tab", { name: "Register" })).toHaveAttribute("aria-selected", "true");
    await page.getByRole("tab", { name: "Login" }).click();
    await expect(page.getByRole("button", { name: "Login", exact: true })).toBeVisible();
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
    for (const path of ["/auth", "/auth?tab=login"]) {
      await page.goto(path);
      await expect(page).toHaveURL("/");
    }
  });

  test("admin: learner pages → /admin", async ({ page }) => {
    await signIn(page, "admin@test.local", "password123");
    await expect(page).toHaveURL("/admin");
    for (const path of ["/", "/profile", "/my-courses", "/saved"]) {
      await page.goto(path);
      await expect(page).toHaveURL("/admin");
    }
  });

  test("an unfinished account cannot sign in", async ({ page }) => {
    const user = await createTestUser({ complete: false });
    created.push(user.email);
    await signIn(page, user.email, user.password);
    await expect(page.getByText("Incorrect email/mobile or password.")).toBeVisible();
    await expect(page).toHaveURL("/auth?tab=login");
  });
});
