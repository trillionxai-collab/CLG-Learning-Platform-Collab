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
import { openPage } from "../helpers/open-page";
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

test.describe("you", () => {
  /** The page itself, waiting until its form reacts. */
  async function open(page: Page, path: string) {
    await openPage(page, path);
    return page.getByRole("main");
  }
  const SAVED = "Your changes are saved.";
  const shown = (e164: string) => `+91 ${e164.slice(3, 8)} ${e164.slice(8)}`;

  async function addPurchase(userId: string, method: string | null) {
    const stamp = randomUUID();
    const { error } = await db().from("purchases").insert({
      user_id: userId,
      razorpay_order_id: `order_${stamp}`,
      razorpay_payment_id: `pay_${stamp}`,
      amount_paise: 19900,
      status: "paid",
      receipt_no: `CL-2026-E${Math.floor(Math.random() * 1e6)}`,
      method,
      paid_at: "2026-11-27T10:00:00Z",
    });
    if (error) throw error;
  }

  test("photo, name and totals, then the rows in order", async ({ page }) => {
    const user = await learner(page, { access: true });
    await db().from("profiles").update({ full_name: "Meera Nair" }).eq("id", user.id);
    await seedProgress(user.id, VIJAYA_ID, 4);
    await seedProgress(user.id, CALM_ID, 1);
    const { data } = await db().from("lesson_progress").select("seconds_watched").eq("user_id", user.id);
    const minutes = Math.floor((data ?? []).reduce((sum, row) => sum + row.seconds_watched, 0) / 60);
    const { error } = await db().from("certificates").insert({
      user_id: user.id,
      course_id: VIJAYA_ID,
      credential_id: `CL-CERT-2026-T${Math.floor(Math.random() * 1e8)}`,
      name_on_certificate: "Meera Nair",
      course_title: "Vijaya Basics",
      lesson_count: 4,
      duration_seconds: 1980,
      issued_at: "2026-12-20T10:00:00Z",
    });
    if (error) throw error;

    await page.setViewportSize({ width: 390, height: 844 });
    const main = await open(page, "/profile");
    await expect(main.getByRole("heading", { name: "Meera Nair", level: 1 })).toBeVisible();
    await expect(main.getByText(`2 courses · ${minutes}m learned · 1 certificate`, { exact: true })).toBeVisible();
    // Verified: nothing to remind about.
    await expect(main.getByText("isn't verified yet")).toHaveCount(0);

    const next = (await lessonIds(CALM_ID))[1];
    const watching = main.getByRole("region", { name: "Continue watching" });
    await expect(watching.getByRole("link")).toHaveCount(1);
    await expect(watching.getByRole("link")).toHaveAttribute("href", `/courses/calm-mind/lessons/${next}`);
    await expect(main.getByRole("link", { name: /Vijaya Basics/ })).toContainText("Issued December 2026");

    const order = await main
      .getByRole("heading", { level: 2 })
      .or(main.getByRole("navigation", { name: "Your account" }).getByRole("link"))
      .or(main.getByRole("button", { name: "Sign out" }))
      .evaluateAll((all) => all.map((el) => el.querySelector("span:not([aria-hidden])")?.textContent ?? el.textContent));
    expect(order).toEqual([
      "Continue watching",
      "Certificates",
      "Edit profile",
      "Email and mobile",
      "Change password",
      "Purchase history",
      "Sign out",
    ]);

    // Computers have My Courses in the side menu, so no second list here.
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(watching).toBeHidden();
  });

  test("continue watching never offers a locked lesson", async ({ page }) => {
    const user = await learner(page);
    await seedProgress(user.id, VIJAYA_ID, 1);
    await page.setViewportSize({ width: 390, height: 844 });
    const main = await open(page, "/profile");
    // Its free preview is watched and the next lesson is locked: nothing to continue.
    await expect(main.getByRole("heading", { name: "Certificates" })).toBeVisible();
    await expect(main.getByRole("region", { name: "Continue watching" })).toHaveCount(0);
  });

  test("a new learner sees what a certificate takes", async ({ page }) => {
    await learner(page);
    const main = await open(page, "/profile");
    await expect(main.getByText("0 courses · 0 sec learned · 0 certificates", { exact: true })).toBeVisible();
    await expect(main.getByText("Finish every lesson in a course to earn its certificate.")).toBeVisible();
  });

  test("each setting opens its own page, with a way back", async ({ page }) => {
    await learner(page);
    for (const [row, path] of [
      ["Edit profile", "/profile/edit"],
      ["Email and mobile", "/profile/contact"],
      ["Change password", "/profile/password"],
      ["Purchase history", "/profile/purchases"],
    ]) {
      const main = await open(page, "/profile");
      await main.getByRole("link", { name: row }).click();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(page.getByRole("heading", { name: row, level: 1 })).toBeVisible();
      await page.getByRole("link", { name: "Back" }).click();
      await expect(page).toHaveURL(/\/profile$/);
    }
  });

  test("on a phone a setting's page has the back arrow instead of the logo", async ({ page }) => {
    await learner(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/profile/edit");
    await expect(page.getByRole("link", { name: "Back" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Cannalogic home" })).toBeHidden();
    await page.goto("/profile");
    await expect(page.getByRole("link", { name: "Cannalogic home" })).toBeVisible();
  });

  test("editing the name updates the header initial and the You page", async ({ page }) => {
    await learner(page);
    const form = await open(page, "/profile/edit");
    await form.getByLabel("Full name").fill("Zed Tester");
    await form.getByRole("button", { name: "Save" }).click();
    await expect(form.getByText(SAVED)).toBeVisible();
    await expect(page.getByRole("link", { name: "Profile", exact: true })).toHaveText("Z");

    await page.getByRole("link", { name: "Back" }).click();
    await expect(page.getByRole("heading", { name: "Zed Tester", level: 1 })).toBeVisible();
  });

  test("a 100 KB png avatar shows in the header; a 3 MB file is rejected", async ({ page }) => {
    await learner(page);
    const form = await open(page, "/profile/edit");
    const file = form.locator('input[type="file"]');

    await file.setInputFiles({ name: "big.png", mimeType: "image/png", buffer: Buffer.alloc(3 * MB, 1) });
    await expect(form.getByText("Image must be 2 MB or smaller")).toBeVisible();

    await file.setInputFiles({ name: "me.png", mimeType: "image/png", buffer: pngOfAboutBytes(100 * 1024) });
    await expect(form.getByText("Image must be 2 MB or smaller")).toHaveCount(0);
    await form.getByRole("button", { name: "Save" }).click();
    await expect(form.getByText(SAVED)).toBeVisible();

    await expect(page.getByRole("link", { name: "Profile", exact: true }).locator("img")).toBeVisible();
  });

  test("changing email takes the codes from both addresses", async ({ page }) => {
    const user = await learner(page);
    // Not a superstring of the old address: the mail catcher matches recipients by substring.
    const newEmail = uniqueEmail("changed");
    cleanup.push(() => deleteUsersByEmail([newEmail]));
    await clearMail(user.email);
    await clearMail(newEmail);

    const form = await open(page, "/profile/contact");
    await form.getByLabel("Email").fill(newEmail);
    await form.getByRole("button", { name: "Save" }).click();

    await expect(form.getByRole("heading", { name: "Confirm your new email" })).toBeVisible();
    const oldCode = await waitForCode(user.email, 0);
    const newCode = await waitForCode(newEmail, 0);
    await form.getByLabel(`Code sent to ${user.email}`).fill(oldCode);
    await form.getByLabel(`Code sent to ${newEmail}`).fill(newCode);
    await form.getByRole("button", { name: "Confirm email" }).click();
    await expect(form.getByText(SAVED)).toBeVisible();

    await expect(form.getByLabel("Email")).toHaveValue(newEmail);
    const { data } = await db().from("profiles").select("email").eq("id", user.id).single();
    expect(data?.email).toBe(newEmail);

    await page.context().clearCookies();
    await signIn(page, newEmail, user.password);
    await expect(page).not.toHaveURL(/\/auth/);
  });

  test("a wrong email code is rejected and the code step stays open", async ({ page }) => {
    const user = await learner(page);
    // Not a superstring of the old address: the mail catcher matches recipients by substring.
    const newEmail = uniqueEmail("changed");
    cleanup.push(() => deleteUsersByEmail([newEmail]));
    const form = await open(page, "/profile/contact");
    await form.getByLabel("Email").fill(newEmail);
    await form.getByRole("button", { name: "Save" }).click();
    await form.getByLabel(`Code sent to ${user.email}`).fill("000000");
    await form.getByLabel(`Code sent to ${newEmail}`).fill("000000");
    await form.getByRole("button", { name: "Confirm email" }).click();
    await expect(form.getByText("That code is wrong or has expired.")).toBeVisible();
    await expect(form.getByRole("heading", { name: "Confirm your new email" })).toBeVisible();
  });

  test("Email and mobile shows both, and changes the mobile with a WhatsApp code", async ({ page }) => {
    const user = await learner(page);
    const form = await open(page, "/profile/contact");
    await expect(form.getByLabel("Email")).toHaveValue(user.email);
    const mobile = form.getByLabel("Mobile number");
    await expect(mobile).toHaveValue(`${user.phone.slice(3, 8)} ${user.phone.slice(8)}`);

    const next = uniquePhone();
    const before = await countWhatsApp(next.e164);
    await mobile.fill("");
    // Clearing it shows the password field, which the browser requires before it submits.
    await form.getByLabel("Current password").fill(user.password);
    await form.getByRole("button", { name: "Save" }).click();
    await expect(form.getByText("Enter a valid 10-digit Indian mobile number.")).toBeVisible();

    await mobile.fill(next.typed);
    await form.getByLabel("Current password").fill("wrong-password");
    await form.getByRole("button", { name: "Save" }).click();
    await expect(form.getByText("Incorrect password.")).toBeVisible();
    expect(await countWhatsApp(next.e164)).toBe(before);

    await form.getByLabel("Current password").fill(user.password);
    await form.getByRole("button", { name: "Save" }).click();
    const code = await waitForWhatsAppCode(next.e164, before);
    const codeField = form.getByLabel(`Code sent on WhatsApp to ${shown(next.e164)}`);
    await codeField.fill(code === "0000" ? "1111" : "0000");
    await form.getByRole("button", { name: "Confirm mobile" }).click();
    await expect(form.getByText("That code is wrong or has expired.")).toBeVisible();

    await codeField.fill(code);
    await form.getByRole("button", { name: "Confirm mobile" }).click();
    await expect(form.getByText(SAVED)).toBeVisible();
    await expect(mobile).toHaveValue(next.typed);
    // The change is over: the password is not asked for (or kept) any more.
    await expect(form.getByLabel("Current password")).toHaveCount(0);
    const { data } = await db().from("profiles").select("phone").eq("id", user.id).single();
    expect(data?.phone).toBe(next.e164);

    await page.context().clearCookies();
    await signIn(page, next.typed, user.password);
    await expect(page).not.toHaveURL(/\/auth/);
  });

  test("Change password needs the current one, and the new one signs in", async ({ page }) => {
    const user = await learner(page);
    const form = await open(page, "/profile/password");
    await expect(form.getByRole("link", { name: "Forgot password?" })).toHaveAttribute("href", "/auth/forgot");

    const submit = form.getByRole("button", { name: "Change password" });
    await form.getByLabel("Current password").fill("not-the-password");
    await form.getByLabel("New password", { exact: true }).fill("a-new-password-1");
    await form.getByLabel("Confirm new password").fill("a-new-password-1");
    await submit.click();
    await expect(form.getByText("Incorrect password.")).toBeVisible();

    await form.getByLabel("Current password").fill(user.password);
    await submit.click();
    await expect(form.getByText("Your password has been changed.")).toBeVisible();

    // This device stays signed in...
    await page.goto("/profile/contact");
    await expect(page.getByLabel("Email")).toHaveValue(user.email);
    // ...and only the new password works from now on.
    await page.context().clearCookies();
    await signIn(page, user.email, "a-new-password-1");
    await expect(page).not.toHaveURL(/\/auth/);
  });

  test("purchase history: each payment opens its receipt", async ({ page }) => {
    const user = await learner(page);
    let main = await open(page, "/profile/purchases");
    await expect(main.getByText("No purchases yet.")).toBeVisible();

    await addPurchase(user.id, null);
    main = await open(page, "/profile/purchases");
    const row = main.getByRole("button", { name: /All-Access Pass/ });
    await expect(row).toContainText("Nov 27, 2026");
    await expect(row).toContainText("₹199");
    await expect(row).not.toContainText("null");

    await row.click();
    const receipt = page.getByRole("dialog", { name: "Receipt" });
    await expect(receipt).toContainText("CL-2026-E");
    await expect(receipt).toContainText("Nov 27, 2026");
    await expect(receipt).toContainText("₹199");
    // How it was paid is not known, so it is left out.
    await expect(receipt).not.toContainText("Paid with");
    await expect(receipt).not.toContainText("null");
    await receipt.getByRole("button", { name: "Close" }).click();
    await expect(receipt).toBeHidden();
  });

  test("Sign out ends the session", async ({ page }) => {
    await learner(page);
    await page.goto("/profile");
    await page.getByRole("button", { name: "Sign out" }).click();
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
