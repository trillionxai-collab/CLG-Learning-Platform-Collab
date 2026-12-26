import { randomUUID } from "node:crypto";
import { deflateSync } from "node:zlib";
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
import { clearMail, waitForCode } from "../helpers/mail";
import { countWhatsApp, waitForWhatsAppCode } from "../helpers/whatsapp";
import { expectNotFound } from "../helpers/not-found";

/**
 * My Courses, Saved, Profile and Certificate. Seed data: "Vijaya Basics"
 * (4 lessons) and "Calm Mind" (4 lessons), both published.
 */

const db = () => adminClient();
const VIJAYA_ID = "c0000000-0000-0000-0000-000000000001";
const CALM_ID = "c0000000-0000-0000-0000-000000000002";
const MB = 1024 * 1024;

const cleanup: Array<() => Promise<void>> = [];
test.afterEach(async () => {
  for (const fn of cleanup.splice(0).reverse()) await fn();
});

type User = Awaited<ReturnType<typeof createTestUser>>;

/** A signed-in learner (optionally with access); removed after the test. */
async function learner(page: Page, opts: { access?: boolean } = {}): Promise<User> {
  await page.route(/mediadelivery\.net/, (route) => route.fulfill({ body: "" }));
  const user = await createTestUser();
  cleanup.push(async () => {
    const files = (await db().storage.from("avatars").list(user.id)).data ?? [];
    if (files.length) await db().storage.from("avatars").remove(files.map((f) => `${user.id}/${f.name}`));
    await revokeAccess(user.id);
    await deleteUsersByEmail([user.email]);
  });
  if (opts.access) await grantAccess(user.id);
  await signIn(page, user.email);
  return user;
}

async function lessonIds(courseId: string): Promise<string[]> {
  const { data, error } = await db().from("lessons").select("id").eq("course_id", courseId).eq("status", "published").order("position");
  if (error) throw error;
  return data.map((l) => l.id);
}

/** Progress rows: the first `done` lessons of a course complete, the rest untouched. */
async function seedProgress(userId: string, courseId: string, done: number) {
  const ids = (await lessonIds(courseId)).slice(0, done);
  const rows = ids.map((lesson_id) => ({
    user_id: userId,
    lesson_id,
    watched_until: 300,
    seconds_watched: 600,
    last_position: 300,
    completed_at: new Date().toISOString(),
  }));
  const { error } = await db().from("lesson_progress").insert(rows);
  if (error) throw error;
}

/** A valid PNG of roughly `bytes` size (incompressible noise). */
function pngOfAboutBytes(bytes: number): Buffer {
  const side = Math.ceil(Math.sqrt(bytes / 3));
  const raw = Buffer.alloc(side * (side * 3 + 1));
  for (let y = 0; y < side; y++) {
    const row = y * (side * 3 + 1);
    raw[row] = 0;
    for (let i = 1; i <= side * 3; i++) raw[row + i] = Math.floor(Math.random() * 256);
  }
  const table = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const b of buf) c = table[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(side, 0);
  ihdr.writeUInt32BE(side, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 0 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

test.describe("saved", () => {
  test("saving a course lists it under Courses; unsaving removes it", async ({ page }) => {
    await learner(page);
    await page.getByRole("button", { name: "Save Vijaya Basics" }).click();
    await expect(page.getByRole("button", { name: "Remove Vijaya Basics from saved" })).toBeVisible();

    await page.goto("/saved");
    await expect(page.getByRole("link", { name: "All (1)" })).toBeVisible();
    await page.getByRole("link", { name: "Courses (1)" }).click();
    await expect(page.getByRole("heading", { name: "Vijaya Basics" })).toBeVisible();
    await expect(page.getByText("Course · Natural Living")).toBeVisible();
    await expect(page.getByRole("link", { name: "Lessons (0)" })).toBeVisible();

    await page.getByRole("button", { name: "Remove Vijaya Basics from saved" }).click();
    await expect(page.getByRole("heading", { name: "Vijaya Basics" })).toHaveCount(0);
    await expect(page.getByText("Nothing saved yet")).toBeVisible();

    // Discover agrees.
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Save Vijaya Basics" })).toBeVisible();
  });

  test("saving a lesson lists it under Lessons", async ({ page }) => {
    await learner(page);
    const { data } = await db().from("lessons").select("id").eq("bunny_video_id", "seed-video-1-1").single();
    await page.goto(`/courses/vijaya-basics/lessons/${data!.id}`);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("button", { name: "Saved", exact: true })).toBeVisible();

    await page.goto("/saved?tab=lessons");
    await expect(page.getByRole("link", { name: "Lessons (1)" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "What is Vijaya?" })).toBeVisible();
    await expect(page.getByText("Lesson 1 · Vijaya Basics")).toBeVisible();
    await page.getByRole("link", { name: /What is Vijaya\?/ }).click();
    await expect(page).toHaveURL(`/courses/vijaya-basics/lessons/${data!.id}`);
  });
});

test.describe("my courses", () => {
  test("tabs count started, in-progress and completed courses", async ({ page }) => {
    const user = await learner(page, { access: true });
    await seedProgress(user.id, VIJAYA_ID, 1); // 1 of 4: in progress
    await seedProgress(user.id, CALM_ID, 4); // 4 of 4: completed
    const { error } = await db().rpc("issue_certificate", { user_id: user.id, course_id: CALM_ID });
    if (error) throw error;

    await page.goto("/my-courses");
    await expect(page.getByRole("link", { name: "All (2)" })).toBeVisible();
    await expect(page.getByRole("link", { name: "In Progress (1)" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Completed (1)" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Vijaya Basics" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Calm Mind" })).toBeVisible();
    const started = page.getByRole("link", { name: /Vijaya Basics/ });
    await expect(started).toHaveAccessibleName("Vijaya Basics 1 of 4 lessons watched");
    await expect(started).toHaveAttribute("href", `/courses/vijaya-basics/lessons/${(await lessonIds(VIJAYA_ID))[1]}`);
    expect(await page.getByRole("progressbar").evaluateAll((bars) => bars.map((b) => b.ariaValueNow))).toEqual(
      expect.arrayContaining(["25", "100"]),
    );

    await page.getByRole("link", { name: "In Progress (1)" }).click();
    await expect(page.getByRole("heading", { name: "Vijaya Basics" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Calm Mind" })).toHaveCount(0);

    await page.getByRole("link", { name: "Completed (1)" }).click();
    await expect(page.getByRole("heading", { name: "Calm Mind" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Vijaya Basics" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Calm Mind Completed" })).toBeVisible();
    await page.getByRole("link", { name: "View certificate" }).click();
    await expect(page).toHaveURL(/\/certificates\/CL-CERT-/);
    await expect(page.getByRole("heading", { name: "Calm Mind" })).toBeVisible();
  });

  test("a learner with no progress sees an empty state", async ({ page }) => {
    await learner(page);
    await page.goto("/my-courses");
    await expect(page.getByRole("link", { name: "All (0)" })).toBeVisible();
    await expect(page.getByText("You haven't started a course yet")).toBeVisible();
  });
});

test.describe("profile", () => {
  test("editing the name updates the header initial and the profile name", async ({ page }) => {
    await learner(page);
    await page.goto("/profile");
    await page.getByRole("button", { name: "Edit Profile" }).click();
    const dialog = page.getByRole("dialog", { name: "Edit Profile" });
    await dialog.getByLabel("Full Name").fill("Zed Tester");
    await dialog.getByRole("button", { name: "Save Changes" }).click();
    await expect(dialog).toBeHidden();

    await expect(page.getByRole("heading", { name: "Zed Tester", level: 1 })).toBeVisible();
    await expect(page.getByRole("link", { name: "Profile", exact: true })).toHaveText("Z");
  });

  test("a 100 KB png avatar shows in the header; a 3 MB file is rejected", async ({ page }) => {
    await learner(page);
    await page.goto("/profile");
    await page.getByRole("button", { name: "Edit Profile" }).click();
    const dialog = page.getByRole("dialog", { name: "Edit Profile" });

    await dialog.locator('input[type="file"]').setInputFiles({
      name: "big.png",
      mimeType: "image/png",
      buffer: Buffer.alloc(3 * MB, 1),
    });
    await expect(dialog.getByText("Image must be 2 MB or smaller")).toBeVisible();

    await dialog.locator('input[type="file"]').setInputFiles({
      name: "me.png",
      mimeType: "image/png",
      buffer: pngOfAboutBytes(100 * 1024),
    });
    await expect(dialog.getByText("Image must be 2 MB or smaller")).toHaveCount(0);
    await dialog.getByRole("button", { name: "Save Changes" }).click();
    await expect(dialog).toBeHidden();

    await expect(page.getByRole("link", { name: "Profile", exact: true }).locator("img")).toBeVisible();
    // The old picture is replaced when the next one is saved.
  });

  test("changing email takes the codes from both addresses", async ({ page }) => {
    const user = await learner(page);
    // Not a superstring of the old address: the mail catcher matches recipients by substring.
    const newEmail = uniqueEmail("changed");
    cleanup.push(() => deleteUsersByEmail([newEmail]));
    await clearMail(user.email);
    await clearMail(newEmail);

    await page.goto("/profile");
    await page.getByRole("button", { name: "Edit Profile" }).click();
    const dialog = page.getByRole("dialog", { name: "Edit Profile" });
    await dialog.getByLabel("Email").fill(newEmail);
    await dialog.getByRole("button", { name: "Save Changes" }).click();

    await expect(dialog.getByRole("heading", { name: "Confirm your new email" })).toBeVisible();
    const oldCode = await waitForCode(user.email, 0);
    const newCode = await waitForCode(newEmail, 0);
    await dialog.getByLabel(`Code sent to ${user.email}`).fill(oldCode);
    await dialog.getByLabel(`Code sent to ${newEmail}`).fill(newCode);
    await dialog.getByRole("button", { name: "Confirm Email" }).click();
    await expect(dialog).toBeHidden();

    await expect(page.getByText(newEmail, { exact: true })).toBeVisible();
    const { data } = await db().from("profiles").select("email").eq("id", user.id).single();
    expect(data?.email).toBe(newEmail);

    await page.context().clearCookies();
    await signIn(page, newEmail, user.password);
    await expect(page).not.toHaveURL(/\/auth/);
  });

  test("a wrong email code is rejected and the dialog stays open", async ({ page }) => {
    const user = await learner(page);
    // Not a superstring of the old address: the mail catcher matches recipients by substring.
    const newEmail = uniqueEmail("changed");
    cleanup.push(() => deleteUsersByEmail([newEmail]));
    await page.goto("/profile");
    await page.getByRole("button", { name: "Edit Profile" }).click();
    const dialog = page.getByRole("dialog", { name: "Edit Profile" });
    await dialog.getByLabel("Email").fill(newEmail);
    await dialog.getByRole("button", { name: "Save Changes" }).click();
    await dialog.getByLabel(`Code sent to ${user.email}`).fill("000000");
    await dialog.getByLabel(`Code sent to ${newEmail}`).fill("000000");
    await dialog.getByRole("button", { name: "Confirm Email" }).click();
    await expect(dialog.getByText("That code is wrong or has expired.")).toBeVisible();
  });

  test("shows the email and mobile, and Edit Profile changes the mobile with a WhatsApp code", async ({ page }) => {
    const user = await learner(page);
    const shown = (e164: string) => `+91 ${e164.slice(3, 8)} ${e164.slice(8)}`;
    await page.goto("/profile");
    await expect(page.getByText(user.email, { exact: true })).toBeVisible();
    await expect(page.getByText(shown(user.phone), { exact: true })).toBeVisible();

    const next = uniquePhone();
    const before = await countWhatsApp(next.e164);
    await page.getByRole("button", { name: "Edit Profile" }).click();
    const dialog = page.getByRole("dialog", { name: "Edit Profile" });
    const mobile = dialog.getByPlaceholder("98765 43210");
    await expect(mobile).toHaveValue(`${user.phone.slice(3, 8)} ${user.phone.slice(8)}`);

    await mobile.fill("");
    // Clearing it shows the password field, which the browser requires before it submits.
    await dialog.getByLabel("Current Password").fill(user.password);
    await dialog.getByRole("button", { name: "Save Changes" }).click();
    await expect(dialog.getByText("Enter a valid 10-digit Indian mobile number.")).toBeVisible();

    await mobile.fill(next.typed);
    await dialog.getByLabel("Current Password").fill("wrong-password");
    await dialog.getByRole("button", { name: "Save Changes" }).click();
    await expect(dialog.getByText("Incorrect password.")).toBeVisible();
    expect(await countWhatsApp(next.e164)).toBe(before);

    await dialog.getByLabel("Current Password").fill(user.password);
    await dialog.getByRole("button", { name: "Save Changes" }).click();
    const code = await waitForWhatsAppCode(next.e164, before);
    const codeField = dialog.getByLabel(`Code sent on WhatsApp to ${shown(next.e164)}`);
    await codeField.fill(code === "0000" ? "1111" : "0000");
    await dialog.getByRole("button", { name: "Confirm Mobile" }).click();
    await expect(dialog.getByText("That code is wrong or has expired.")).toBeVisible();

    await codeField.fill(code);
    await dialog.getByRole("button", { name: "Confirm Mobile" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(shown(next.e164), { exact: true })).toBeVisible();
    const { data } = await db().from("profiles").select("phone").eq("id", user.id).single();
    expect(data?.phone).toBe(next.e164);

    await page.context().clearCookies();
    await signIn(page, next.typed, user.password);
    await expect(page).not.toHaveURL(/\/auth/);
  });

  test("Change Password needs the current one, and the new one signs in", async ({ page }) => {
    const user = await learner(page);
    await page.goto("/profile");
    await page.getByRole("button", { name: "Change Password" }).click();
    const dialog = page.getByRole("dialog", { name: "Change Password" });
    await expect(dialog.getByRole("link", { name: "Forgot password?" })).toHaveAttribute("href", "/auth/forgot");

    const submit = dialog.getByRole("button", { name: "Change Password" });
    await dialog.getByLabel("Current Password").fill("not-the-password");
    await dialog.getByLabel("New Password", { exact: true }).fill("a-new-password-1");
    await dialog.getByLabel("Confirm New Password").fill("a-new-password-1");
    await submit.click();
    await expect(dialog.getByText("Incorrect password.")).toBeVisible();

    await dialog.getByLabel("Current Password").fill(user.password);
    await submit.click();
    await expect(dialog.getByText("Your password has been changed.")).toBeVisible();
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(dialog).toBeHidden();

    // This device stays signed in...
    await page.reload();
    await expect(page.getByText(user.email, { exact: true })).toBeVisible();
    // ...and only the new password works from now on.
    await page.context().clearCookies();
    await signIn(page, user.email, "a-new-password-1");
    await expect(page).not.toHaveURL(/\/auth/);
  });

  test("stats, purchase history and the receipt", async ({ page }) => {
    const user = await learner(page);
    await seedProgress(user.id, VIJAYA_ID, 2);
    const stamp = randomUUID();
    const { error } = await db().from("purchases").insert({
      user_id: user.id,
      razorpay_order_id: `order_${stamp}`,
      razorpay_payment_id: `pay_${stamp}`,
      amount_paise: 19900,
      status: "paid",
      receipt_no: `CL-2026-E${Math.floor(Math.random() * 1e6)}`,
      method: null,
      paid_at: "2026-11-27T10:00:00Z",
    });
    if (error) throw error;

    await page.goto("/profile");
    await expect(page.getByText("Courses", { exact: true }).locator("..")).toContainText("1");
    await expect(page.getByText("Learned", { exact: true }).locator("..")).toContainText("0.3h");
    const row = page.getByRole("button", { name: /Cannalogic All-Access Pass/ });
    await expect(row).toContainText("Single platform fee • Nov 27, 2026 • CL-2026-E");
    await expect(row).toContainText("₹199");
    await expect(row).not.toContainText("null");

    await row.click();
    const receipt = page.getByRole("dialog", { name: "Order Receipt" });
    await expect(receipt).toContainText("Nov 27, 2026");
    await expect(receipt).toContainText("₹199");
    await expect(receipt).not.toContainText("Course");
    await expect(receipt).not.toContainText("null");
  });

  test("Sign Out ends the session", async ({ page }) => {
    await learner(page);
    await page.goto("/profile");
    await page.getByRole("button", { name: "Sign Out" }).click();
    await expect(page).toHaveURL(/\/auth/);
  });
});

test.describe("certificate", () => {
  async function certificateFor(user: User, courseId = CALM_ID): Promise<string> {
    const credentialId = `CL-CERT-2026-T${Math.floor(Math.random() * 1e8)}`;
    const { error } = await db().from("certificates").insert({
      user_id: user.id,
      course_id: courseId,
      credential_id: credentialId,
      name_on_certificate: "Anjali Sharma",
      course_title: "Calm Mind",
      lesson_count: 4,
      duration_seconds: 3720,
    });
    if (error) throw error;
    return credentialId;
  }

  test("only the owner can open a certificate", async ({ page, browser }) => {
    const owner = await learner(page);
    const credentialId = await certificateFor(owner);

    await page.goto(`/certificates/${credentialId}`);
    await expect(page.getByRole("heading", { name: "Anjali Sharma" })).toBeVisible();
    await expect(page.getByText("CERTIFICATE OF COMPLETION")).toBeVisible();
    await expect(page.getByText(credentialId)).toBeVisible();
    await expect(page.getByRole("button", { name: "Save Certificate" })).toBeVisible();

    const other = await browser.newPage();
    await learner(other);
    await expectNotFound(other, `/certificates/${credentialId}`, ["Anjali Sharma", "CERTIFICATE OF COMPLETION"]);
    await expectNotFound(other, "/certificates/CL-CERT-0000-000000");
    await other.close();
  });

  test("shows the issued title, lesson count and duration even when the course is no longer published", async ({ page }) => {
    const owner = await learner(page);
    // The seeded draft course is not readable by learners, like an unpublished one.
    const credentialId = await certificateFor(owner, "c0000000-0000-0000-0000-000000000003");
    await page.goto(`/certificates/${credentialId}`);
    await expect(page.getByRole("heading", { name: "Calm Mind" }).first()).toBeVisible();
    await expect(page.getByText("4 lessons • 1h 2m guided learning")).toBeVisible();
    await page.goto("/profile");
    await expect(page.getByText("Calm Mind")).toBeVisible();
  });

  test("Share Certificate copies the page URL", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const owner = await learner(page);
    const credentialId = await certificateFor(owner);
    await page.goto(`/certificates/${credentialId}`);
    await page.getByRole("button", { name: "Share Certificate" }).click();
    await expect(page.getByRole("button", { name: "Link copied" })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url());
  });
});
