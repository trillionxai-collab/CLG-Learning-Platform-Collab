import { expect, test, type Page } from "@playwright/test";
import { signIn } from "../helpers/auth";
import {
  adminClient,
  createTestUser,
  deleteUsersByEmail,
  grantAccess,
  revokeAccess,
  uniqueEmail,
} from "../helpers/db";
import { expectNotFound } from "../helpers/not-found";

/**
 * Admin users: list (AD3) and learner detail (AD3c). Seed admin
 * admin@test.local, learner learner@test.local (+919000000002), password
 * `password123`. Every learner a test needs is created here and deleted
 * afterwards: the seeded learner is only read, because other spec files run
 * in parallel and rely on it having no progress, no access and its mobile.
 */

const db = () => adminClient();
const ADMIN = "admin@test.local";
const VIJAYA_ID = "c0000000-0000-0000-0000-000000000001"; // 4 published lessons
const CALM_ID = "c0000000-0000-0000-0000-000000000002"; // 4 published lessons

const cleanup: Array<() => Promise<void>> = [];
test.afterEach(async () => {
  for (const fn of cleanup.splice(0).reverse()) await fn();
});

type User = Awaited<ReturnType<typeof createTestUser>>;

/** A learner with a name you can search for; removed (with purchases) after the test. */
async function learner(name: string): Promise<User> {
  const user = await createTestUser();
  cleanup.push(async () => {
    await revokeAccess(user.id);
    await deleteUsersByEmail([user.email]);
  });
  const { error } = await db().from("profiles").update({ full_name: name }).eq("id", user.id);
  if (error) throw error;
  return user;
}

const stamp = () => `${Date.now()}${Math.floor(Math.random() * 1000)}`;

async function addPurchase(
  userId: string,
  fields: { status: "paid" | "duplicate"; method?: string | null; receiptNo?: string | null },
): Promise<string> {
  const id = `pay_${fields.status}_${stamp()}`;
  const { error } = await db().from("purchases").insert({
    user_id: userId,
    razorpay_order_id: `order_${fields.status}_${stamp()}`,
    razorpay_payment_id: id,
    amount_paise: 19900,
    status: fields.status,
    method: fields.method ?? null,
    receipt_no: fields.receiptNo ?? null,
    paid_at: new Date().toISOString(),
  });
  if (error) throw error;
  return id;
}

async function completeLessons(userId: string, courseId: string, done: number, started = 0) {
  const { data, error } = await db()
    .from("lessons")
    .select("id")
    .eq("course_id", courseId)
    .eq("status", "published")
    .order("position");
  if (error) throw error;
  const rows = data.slice(0, done + started).map((lesson, index) => ({
    user_id: userId,
    lesson_id: lesson.id,
    watched_until: 100,
    seconds_watched: 100,
    last_position: 100,
    completed_at: index < done ? new Date().toISOString() : null,
  }));
  const insert = await db().from("lesson_progress").insert(rows);
  if (insert.error) throw insert.error;
}

const usersTable = (page: Page) => page.getByRole("table", { name: "Users" });
const rowFor = (page: Page, text: string) => usersTable(page).getByRole("row").filter({ hasText: text });

async function search(page: Page, query: string, access = "") {
  const params = new URLSearchParams({ q: query });
  if (access) params.set("access", access);
  await page.goto(`/admin/users?${params}`);
}

test("the seeded learner appears in the list without any Phase 2 column", async ({ page }) => {
  await signIn(page, ADMIN);
  await page.goto("/admin/users");
  await expect(page.getByRole("heading", { name: "Users", exact: true })).toBeVisible();

  await search(page, "learner@test.local");
  const row = rowFor(page, "learner@test.local");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("Test Learner");
  await expect(row).toContainText("Free");

  const head = usersTable(page).getByRole("columnheader");
  await expect(head).toHaveText(["Learner", "Latest Course", "Progress", "Access", "Last Login"]);
  await expect(page.getByText("Affiliated Partner")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Affiliates" })).toHaveCount(0);

  const tabs = page.getByRole("navigation", { name: "Access filter" });
  await expect(tabs.getByRole("link")).toHaveText(["All", "Paid", "Free"]);
  await expect(tabs.getByRole("link", { name: "All" })).toHaveAttribute("aria-current", "true");
});

test("searching the mobile number as typed finds the learner; % and _ match literally", async ({ page }) => {
  await signIn(page, ADMIN);
  await search(page, "90000 00002");
  await expect(rowFor(page, "learner@test.local")).toHaveCount(1);
  await expect(rowFor(page, "admin@test.local")).toHaveCount(0);

  await search(page, "+91 90000 00002");
  await expect(rowFor(page, "learner@test.local")).toHaveCount(1);

  await search(page, "Test Lear");
  await expect(rowFor(page, "learner@test.local")).toHaveCount(1);

  // A wildcard typed into the box is text, not a pattern.
  await search(page, "%");
  await expect(page.getByText("No users match.")).toBeVisible();
  await search(page, "test_learner");
  await expect(page.getByText("No users match.")).toBeVisible();
});

test("the Paid tab leaves out a learner until a paid purchase exists", async ({ page }) => {
  const name = `Tabs Learner ${stamp()}`;
  const user = await learner(name);
  await signIn(page, ADMIN);

  await search(page, user.email, "paid");
  await expect(page.getByText("No users match.")).toBeVisible();
  await search(page, user.email, "free");
  await expect(rowFor(page, user.email)).toHaveCount(1);
  await expect(page.getByRole("navigation", { name: "Access filter" }).getByRole("link", { name: "Free" })).toHaveAttribute(
    "aria-current",
    "true",
  );

  // The seeded learner has never paid.
  await search(page, "learner@test.local", "paid");
  await expect(page.getByText("No users match.")).toBeVisible();

  await grantAccess(user.id);
  await search(page, user.email, "paid");
  const row = rowFor(page, user.email);
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("Full Access");
  await search(page, user.email, "free");
  await expect(page.getByText("No users match.")).toBeVisible();

  // The tab links keep the search.
  await search(page, user.email);
  await page.getByRole("navigation", { name: "Access filter" }).getByRole("link", { name: "Paid" }).click();
  await expect(page).toHaveURL(/access=paid/);
  await expect(page).toHaveURL(new RegExp(`q=${encodeURIComponent(user.email).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
  await expect(rowFor(page, user.email)).toHaveCount(1);
});

test("the list shows the latest course with its progress, and flags a double charge", async ({ page }) => {
  const user = await learner(`Progress Learner ${stamp()}`);
  // Calm Mind is finished first, Vijaya Basics is the latest (2 of 4 done, a third started).
  await completeLessons(user.id, CALM_ID, 4);
  await new Promise((resolve) => setTimeout(resolve, 50));
  await completeLessons(user.id, VIJAYA_ID, 2, 1);
  await grantAccess(user.id);
  await addPurchase(user.id, { status: "duplicate" });

  await signIn(page, ADMIN);
  await search(page, user.email);
  const row = rowFor(page, user.email);
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("Vijaya Basics");
  await expect(row).toContainText("50%");
  await expect(row.getByText("Paid twice")).toBeVisible();

  // Nobody else is flagged.
  await search(page, "learner@test.local");
  await expect(rowFor(page, "learner@test.local").getByText("Paid twice")).toHaveCount(0);

  await search(page, user.email);
  await row.getByRole("link").first().click();
  await expect(page).toHaveURL(/\/admin\/users\/[0-9a-f-]{36}$/);
});

test("the detail page shows the account, course progress, certificate and receipt", async ({ page }) => {
  const name = `Detail Learner ${stamp()}`;
  const user = await learner(name);
  await completeLessons(user.id, VIJAYA_ID, 2, 1);
  await completeLessons(user.id, CALM_ID, 4);
  const credential = `CL-CERT-E2E-${stamp()}`;
  const cert = await db().from("certificates").insert({
    user_id: user.id,
    course_id: CALM_ID,
    credential_id: credential,
    name_on_certificate: name,
    course_title: "Calm Mind",
    lesson_count: 4,
    duration_seconds: 0,
  });
  if (cert.error) throw cert.error;
  const receipt = `CL-E2E-${stamp()}`;
  await addPurchase(user.id, { status: "paid", method: "upi", receiptNo: receipt });

  await signIn(page, ADMIN);
  await page.goto(`/admin/users/${user.id}`);

  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  const account = page.getByRole("region", { name: "Account" });
  await expect(account).toContainText(user.email);
  await expect(account).toContainText(`+91 ${user.phone.slice(3, 8)} ${user.phone.slice(8)}`);
  await expect(account).toContainText(/Joined\s*[A-Z][a-z]{2} \d{1,2}, \d{4}/);
  await expect(account).toContainText(/Last Login\s*Never/);

  const stats = page.getByRole("region", { name: "Learning summary" });
  await expect(stats.getByRole("group", { name: "Enrolled Courses" })).toContainText("2");
  await expect(stats.getByRole("group", { name: "Lessons Completed" })).toContainText("6 / 8");
  await expect(stats.getByRole("group", { name: "Certificates" })).toContainText("1");

  const progress = page.getByRole("region", { name: "Course progress" });
  await expect(progress.getByRole("listitem").filter({ hasText: "Vijaya Basics" })).toContainText("2 of 4 lessons completed");
  await expect(progress.getByRole("listitem").filter({ hasText: "Vijaya Basics" })).toContainText("50%");
  await expect(progress.getByRole("listitem").filter({ hasText: "Calm Mind" })).toContainText("100%");

  await expect(page.getByRole("region", { name: "Certificates" })).toContainText(credential);
  await expect(page.getByRole("region", { name: "Certificates" })).toContainText("Calm Mind");

  const access = page.getByRole("region", { name: "Access" });
  await expect(access).toContainText(/Paid ₹199 on [A-Z][a-z]{2} \d{1,2}, \d{4}/);
  await expect(access).toContainText(`Receipt ${receipt}`);
  await expect(access).toContainText("UPI");
  await expect(access.getByText("Paid twice")).toHaveCount(0);

  // Phase 2 and out-of-scope controls are not there.
  for (const text of ["Reset Password", "Promote to Affiliate", "Reassign", "Affiliated Partner"]) {
    await expect(page.getByText(text)).toHaveCount(0);
  }
  await expect(page.getByRole("link", { name: "Users", exact: true }).first()).toBeVisible();
});

test("each video shows how much was watched and the time spent", async ({ page }) => {
  const user = await learner(`Watching Learner ${stamp()}`);
  const { data: lessons, error } = await db()
    .from("lessons")
    .select("id, title, duration_seconds")
    .eq("course_id", VIJAYA_ID)
    .eq("status", "published")
    .order("position");
  if (error) throw error;
  const [first, second, third] = lessons;
  const now = new Date().toISOString();
  const insert = await db().from("lesson_progress").insert([
    // Finished, and watched again: more time than the video is long.
    { user_id: user.id, lesson_id: first.id, watched_until: first.duration_seconds, seconds_watched: 720, last_position: 0, completed_at: now },
    { user_id: user.id, lesson_id: second.id, watched_until: Math.ceil(second.duration_seconds * 0.9), seconds_watched: 45, last_position: 0, completed_at: null },
  ]);
  if (insert.error) throw insert.error;

  await signIn(page, ADMIN);
  await page.goto(`/admin/users/${user.id}`);
  const videos = page.getByRole("list", { name: "Videos in Vijaya Basics" }).getByRole("listitem");
  await expect(videos).toHaveCount(4);
  await expect(videos.nth(0)).toContainText(first.title);
  await expect(videos.nth(0)).toContainText("100%");
  await expect(videos.nth(0)).toContainText("12m spent • 5:12 video • just now");
  await expect(videos.nth(0).getByLabel("Finished")).toBeVisible();
  await expect(videos.nth(1)).toContainText("90%");
  await expect(videos.nth(1)).toContainText("45 sec spent");
  await expect(videos.nth(1).getByLabel("Finished")).toHaveCount(0);
  await expect(videos.nth(2)).toContainText(third.title);
  await expect(videos.nth(2)).toContainText("Not started");
  await expect(videos.nth(2)).not.toContainText("%");

  const course = page.getByRole("region", { name: "Course progress" });
  await expect(course).toContainText("1 of 4 lessons completed • 12m spent");
  await expect(course).toContainText("25%");
  await expect(page.getByRole("region", { name: "Learning summary" }).getByRole("group", { name: "Watch Time" })).toContainText("12m");
});

test("a payment with no method or receipt never prints null", async ({ page }) => {
  const user = await learner(`Plain Payer ${stamp()}`);
  await addPurchase(user.id, { status: "paid" });
  await signIn(page, ADMIN);
  await page.goto(`/admin/users/${user.id}`);
  const access = page.getByRole("region", { name: "Access" });
  await expect(access).toContainText(/Paid ₹199 on [A-Z][a-z]{2} \d{1,2}, \d{4}/);
  await expect(access).not.toContainText("null");
  await expect(access).not.toContainText("Receipt");
});

test("a learner who has not paid shows as Free with no payments", async ({ page }) => {
  const user = await learner(`Free Learner ${stamp()}`);
  await signIn(page, ADMIN);
  await page.goto(`/admin/users/${user.id}`);
  const access = page.getByRole("region", { name: "Access" });
  await expect(access).toContainText("Free");
  await expect(access).toContainText("No payment yet");
  await expect(page.getByRole("region", { name: "Course progress" })).toContainText("No lessons started yet.");
  await expect(page.getByRole("region", { name: "Certificates" })).toContainText("No certificates yet.");
});

test("a duplicate payment shows the refund-manually line", async ({ page }) => {
  const user = await learner(`Double Payer ${stamp()}`);
  await grantAccess(user.id);
  const paymentId = await addPurchase(user.id, { status: "duplicate" });
  await signIn(page, ADMIN);
  await page.goto(`/admin/users/${user.id}`);
  await expect(
    page
      .getByRole("region", { name: "Access" })
      .getByText(
        new RegExp(`Paid twice on [A-Z][a-z]{2} \\d{1,2}, \\d{4} • payment ${paymentId} • refund manually in Razorpay`),
      ),
  ).toBeVisible();
});

/** The sign-up page: details, Continue, then the mobile and Send Verification. */
async function startSignUp(page: Page, email: string, typedMobile: string) {
  await page.getByLabel("Full Name").fill("Newcomer");
  await page.getByLabel("Email Address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("password123");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Mobile Number", { exact: true }).fill(typedMobile);
  await page.getByRole("button", { name: "Send Verification" }).click();
}

test("Clear mobile number asks first, then frees the number for sign-up", async ({ page }) => {
  const user = await learner(`Phone Learner ${stamp()}`);
  const typed = `${user.phone.slice(3, 8)} ${user.phone.slice(8)}`;
  const newcomer = uniqueEmail("newcomer");
  cleanup.push(() => deleteUsersByEmail([newcomer]));

  // Taken: sign-up refuses the number.
  await page.goto("/auth");
  await page.getByRole("tab", { name: "Sign Up" }).click();
  await startSignUp(page, newcomer, typed);
  await expect(page.getByText("This mobile number is already registered. Sign in instead.")).toBeVisible();

  await signIn(page, ADMIN);
  await page.goto(`/admin/users/${user.id}`);
  await page.getByRole("button", { name: "Clear mobile number" }).click();

  // The confirm step: cancelling changes nothing.
  const confirm = page.getByRole("group", { name: "Confirm clearing the mobile number" });
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(confirm).toHaveCount(0);
  expect((await db().from("profiles").select("phone").eq("id", user.id).single()).data?.phone).toBe(user.phone);

  await page.getByRole("button", { name: "Clear mobile number" }).click();
  await page.getByRole("group", { name: "Confirm clearing the mobile number" }).getByRole("button", { name: "Clear it" }).click();
  await expect(page.getByRole("region", { name: "Account" })).toContainText("Not set");
  await expect(page.getByRole("button", { name: "Clear mobile number" })).toHaveCount(0);
  expect((await db().from("profiles").select("phone").eq("id", user.id).single()).data?.phone).toBeNull();

  // Free: a new sign-up with that number gets as far as the email code.
  await page.context().clearCookies();
  await page.goto("/auth");
  await page.getByRole("tab", { name: "Sign Up" }).click();
  await startSignUp(page, newcomer, typed);
  await expect(page.getByLabel("WhatsApp Verification Code", { exact: true })).toBeVisible();
});

test("a learner is redirected away from the users pages", async ({ page }) => {
  const user = await learner(`Hidden Learner ${stamp()}`);
  await signIn(page, "learner@test.local");
  for (const path of ["/admin/users", `/admin/users/${user.id}`]) {
    await page.goto(path);
    await expect(page).not.toHaveURL(/\/admin/);
    await expect(page.getByRole("table", { name: "Users" })).toHaveCount(0);
    await expect(page.getByText(user.email)).toHaveCount(0);
  }
});

test("a demoted admin with a stale token gets 404 and no user data", async ({ page }) => {
  const admin = await createTestUser();
  cleanup.push(() => deleteUsersByEmail([admin.email]));
  await db().from("profiles").update({ role: "admin" }).eq("id", admin.id);
  const target = await learner(`Secret Learner ${stamp()}`);
  await signIn(page, admin.email);

  await db().from("profiles").update({ role: "learner" }).eq("id", admin.id);
  for (const path of ["/admin/users", `/admin/users/${target.id}`]) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(404);
    await expect(page.getByText(target.email)).toHaveCount(0);
  }
});

test("admin accounts are not listed", async ({ page }) => {
  await signIn(page, ADMIN);
  await search(page, ADMIN);
  await expect(page.getByText("No users match.")).toBeVisible();
});

test("a detail page for an unknown, malformed or admin id is not found", async ({ page }) => {
  await signIn(page, ADMIN);
  const SEED_ADMIN_ID = "11111111-1111-1111-1111-111111111111";
  for (const id of ["not-a-uuid", "99999999-9999-4999-8999-999999999999", SEED_ADMIN_ID]) {
    await expectNotFound(page, `/admin/users/${id}`);
  }
});
