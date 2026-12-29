import { expect, test, type Page } from "@playwright/test";
import { signIn } from "../helpers/auth";
import {
  adminClient,
  createTestUser,
  deleteUsersByEmail,
  grantAccess,
  revokeAccess,
  uniqueEmail,
  uniquePhone,
} from "../helpers/db";
import { expectOriginalLogo } from "../helpers/logo";
import { waitForCode } from "../helpers/mail";
import { countWhatsApp, waitForWhatsAppCode } from "../helpers/whatsapp";

/**
 * Admin shell, Overview (AD1) and Admin profile (AD7). Seed admin
 * admin@test.local, learner learner@test.local (password `password123`).
 * Other spec files create users in parallel, so the Total Users check is
 * "up by at least 1"; the counters only an admin changes are exact.
 */

const db = () => adminClient();
const ADMIN = "admin@test.local";

const cleanup: Array<() => Promise<void>> = [];
test.afterEach(async () => {
  for (const fn of cleanup.splice(0).reverse()) await fn();
});

async function count(table: string, filter?: [string, string]): Promise<number> {
  let query = db().from(table).select("*", { count: "exact", head: true });
  if (filter) query = query.eq(filter[0], filter[1]);
  const { count: n, error } = await query;
  if (error) throw error;
  return n ?? 0;
}

/** The big number in a KPI tile. */
function tile(page: Page, name: string) {
  return page.getByRole("group", { name, exact: true });
}

async function tileNumber(page: Page, name: string): Promise<number> {
  const text = await tile(page, name).getByTestId("kpi-value").innerText();
  return Number(text.replace(/[^\d]/g, ""));
}

test("the admin top bar shows the original logo and fits a phone", async ({ page }) => {
  await signIn(page, ADMIN);
  await page.goto("/admin");
  const home = page.getByRole("link", { name: "Cannalogic admin home" });
  await expectOriginalLogo(home);
  await page.setViewportSize({ width: 320, height: 640 });
  await expectOriginalLogo(home);
  const badge = (await home.getByText("Admin", { exact: true }).boundingBox())!;
  const profile = (await page.getByRole("link", { name: "Admin profile" }).boundingBox())!;
  expect(badge.x + badge.width).toBeLessThan(profile.x);
});

test("the overview tiles show the platform counts", async ({ page }) => {
  await signIn(page, ADMIN);
  await page.goto("/admin");

  await expect(page.getByRole("heading", { name: "Platform Overview" })).toBeVisible();
  await expect(page.getByText("Admin", { exact: true }).first()).toBeVisible();

  const publishedCourses = await count("courses", ["status", "published"]);
  const publishedLessons = await count("lessons", ["status", "published"]);
  const draftLessons = await count("lessons", ["status", "draft"]);

  await expect(tile(page, "Published Courses").getByTestId("kpi-value")).toHaveText(String(publishedCourses));
  await expect(tile(page, "Published Courses")).toContainText(
    `${publishedLessons} ${publishedLessons === 1 ? "lesson" : "lessons"} • ${draftLessons} ${draftLessons === 1 ? "draft" : "drafts"}`,
  );
  await expect(tile(page, "Total Users")).toContainText("this week");
  await expect(tile(page, "Paid Learners")).toBeVisible();
  await expect(tile(page, "Avg. Completion").getByTestId("kpi-value")).toHaveText(/^\d+%$/);

  // No Phase 2 tile or button, no bell.
  await expect(page.getByText("Active Affiliates")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Invite Affiliate" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Notifications" })).toHaveCount(0);

  await expect(page.getByRole("link", { name: "Upload Video" })).toHaveAttribute("href", "/admin/content");
  const rail = page.getByRole("navigation", { name: "Main" });
  await expect(rail.getByRole("link")).toHaveCount(3);
  for (const name of ["Overview", "Content", "Users"]) await expect(rail.getByRole("link", { name })).toBeVisible();
  await expect(rail.getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");

  // Top performing content lists the published seed courses.
  const top = page.getByRole("region", { name: "Top Performing Content" });
  await expect(top.getByText("Vijaya Basics")).toBeVisible();
  await expect(top.getByText("Calm Mind")).toBeVisible();
  await expect(top.getByText("Reconnect with Nature")).toHaveCount(0);
});

test("a new learner raises Total Users and shows in the activity feed", async ({ page }) => {
  await signIn(page, ADMIN);
  await page.goto("/admin");
  const before = await tileNumber(page, "Total Users");

  const user = await createTestUser();
  cleanup.push(() => deleteUsersByEmail([user.email]));
  const name = `Newcomer ${Date.now()}`;
  const { error } = await db().from("profiles").update({ full_name: name }).eq("id", user.id);
  if (error) throw error;

  await page.reload();
  expect(await tileNumber(page, "Total Users")).toBeGreaterThanOrEqual(before + 1);
  await expect(page.getByRole("region", { name: "Recent Platform Activity" }).getByText(`${name} signed up`)).toBeVisible();
});

test("a payment counts as a paid learner and a double charge is flagged", async ({ page }) => {
  await signIn(page, ADMIN);
  await page.goto("/admin");
  const before = await tileNumber(page, "Paid Learners");

  const user = await createTestUser();
  cleanup.push(async () => {
    await revokeAccess(user.id);
    await deleteUsersByEmail([user.email]);
  });
  const name = `Payer ${Date.now()}`;
  await db().from("profiles").update({ full_name: name }).eq("id", user.id);
  await grantAccess(user.id);
  const stamp = Date.now();
  const { error } = await db().from("purchases").insert({
    user_id: user.id,
    razorpay_order_id: `order_dup_${stamp}`,
    razorpay_payment_id: `pay_dup_${stamp}`,
    amount_paise: 19900,
    status: "duplicate",
    paid_at: new Date().toISOString(),
  });
  if (error) throw error;

  await page.reload();
  expect(await tileNumber(page, "Paid Learners")).toBeGreaterThanOrEqual(before + 1);
  const feed = page.getByRole("region", { name: "Recent Platform Activity" });
  await expect(feed.getByText(`${name} paid the ₹199 platform fee`)).toBeVisible();
  await expect(feed.getByText(`${name} paid twice, refund manually`)).toBeVisible();
});

test("signed-out visitors go to sign-in and learners go home", async ({ page }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/auth/);

  await signIn(page, "learner@test.local");
  await page.goto("/admin/profile");
  await expect(page).toHaveURL(/^https?:\/\/[^/]+\/$/);
});

test("the layout re-checks the database: a demoted admin with a stale token gets 404", async ({ page }) => {
  const user = await createTestUser();
  cleanup.push(() => deleteUsersByEmail([user.email]));
  await db().from("profiles").update({ role: "admin" }).eq("id", user.id);
  await signIn(page, user.email);
  await expect(page).toHaveURL(/\/admin$/);

  // The token still says admin; the database no longer does.
  await db().from("profiles").update({ role: "learner" }).eq("id", user.id);
  for (const path of ["/admin", "/admin/profile"]) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Platform Overview" })).toHaveCount(0);
  }
});

test("a demoted admin navigating client-side gets no overview data", async ({ page }) => {
  const user = await createTestUser();
  cleanup.push(() => deleteUsersByEmail([user.email]));
  await db().from("profiles").update({ role: "admin", full_name: "Demoted Admin" }).eq("id", user.id);
  await signIn(page, user.email);
  await page.goto("/admin/profile");
  await expect(page.getByRole("heading", { name: "Admin Profile" })).toBeVisible();

  // The token still says admin; the database no longer does. The Overview
  // link is a client-side navigation: the layout is not re-rendered, so the
  // page and its data functions must check on their own.
  await db().from("profiles").update({ role: "learner" }).eq("id", user.id);
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Overview" }).click();

  await expect(page.getByRole("heading", { name: "This page could not be found." })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Platform Overview" })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Total Users" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Recent Platform Activity" })).toHaveCount(0);
});

test("the admin profile shows the account, changes the password and signs out", async ({ page }) => {
  const user = await createTestUser();
  cleanup.push(() => deleteUsersByEmail([user.email]));
  await db().from("profiles").update({ role: "admin", full_name: "Asha Admin" }).eq("id", user.id);
  await signIn(page, user.email);

  await page.getByRole("link", { name: "Admin profile" }).click();
  await expect(page).toHaveURL(/\/admin\/profile$/);
  await expect(page.getByRole("heading", { name: "Admin Profile" })).toBeVisible();
  await expect(page.getByText("Asha Admin")).toBeVisible();
  await expect(page.getByText(user.email)).toBeVisible();
  await expect(page.getByText("Super Admin")).toBeVisible();
  await expect(page.getByText("Admin Notifications")).toHaveCount(0);
  await expect(page.getByText("Platform Preferences")).toHaveCount(0);

  await page.getByRole("button", { name: "Security & Password" }).click();
  const dialog = page.getByRole("dialog", { name: "Change Password" });
  await dialog.getByLabel("Current Password").fill(user.password);
  await dialog.getByLabel("New password", { exact: true }).fill("a-new-password-1");
  await dialog.getByLabel("Confirm New Password").fill("a-new-password-1");
  await dialog.getByRole("button", { name: "Change Password" }).click();
  await expect(dialog.getByText("Your password has been changed.")).toBeVisible();
  await dialog.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Log Out" }).click();
  await expect(page).toHaveURL("/auth?tab=login");
  await signIn(page, user.email, "a-new-password-1");
  await expect(page).toHaveURL(/\/admin$/);

  await page.goto("/admin/profile");
  await page.getByRole("button", { name: "Log Out" }).click();
  await expect(page).toHaveURL("/auth?tab=login");
});

test("the admin adds a mobile and changes the email from the profile", async ({ page }) => {
  const user = await createTestUser();
  cleanup.push(() => deleteUsersByEmail([user.email]));
  // Not a superstring of the old address: the mail catcher matches recipients by substring.
  const newEmail = uniqueEmail("changed");
  cleanup.push(() => deleteUsersByEmail([newEmail]));
  await db().from("profiles").update({ role: "admin", phone: null }).eq("id", user.id);
  await signIn(page, user.email);
  await page.goto("/admin/profile");
  await expect(page.getByText("No mobile added")).toBeVisible();

  const open = page.getByRole("button", { name: "Email & Mobile" });
  const dialog = page.getByRole("dialog", { name: "Email & Mobile" });
  await open.click();
  await expect(dialog.getByLabel("Full Name")).toHaveCount(0);
  await expect(dialog.getByLabel("Change photo")).toHaveCount(0);
  // Recovery proves identity with a code to the mobile, and there is none yet.
  const lostEmail = dialog.getByRole("button", { name: "I can't access my old email" });
  await expect(lostEmail).toHaveCount(0);

  const phone = uniquePhone();
  const sent = await countWhatsApp(phone.e164);
  await dialog.getByPlaceholder("98765 43210").fill(phone.typed);
  await dialog.getByLabel("Current Password").fill(user.password);
  await dialog.getByRole("button", { name: "Save Changes" }).click();
  await dialog.getByLabel(/Code sent on WhatsApp/).fill(await waitForWhatsAppCode(phone.e164, sent));
  await dialog.getByRole("button", { name: "Confirm Mobile" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(`+91 ${phone.typed}`)).toBeVisible();

  await open.click();
  await expect(lostEmail).toBeVisible();
  await dialog.getByLabel("Email").fill(newEmail);
  await dialog.getByRole("button", { name: "Save Changes" }).click();
  await dialog.getByLabel(`Code sent to ${user.email}`).fill(await waitForCode(user.email));
  await dialog.getByLabel(`Code sent to ${newEmail}`).fill(await waitForCode(newEmail));
  await dialog.getByRole("button", { name: "Confirm Email" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(newEmail, { exact: true })).toBeVisible();

  const { data } = await db().from("profiles").select("email, phone").eq("id", user.id).single();
  expect(data).toEqual({ email: newEmail, phone: phone.e164 });
});
