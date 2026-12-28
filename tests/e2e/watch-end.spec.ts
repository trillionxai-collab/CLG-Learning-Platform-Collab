import { expect, test, type Page } from "@playwright/test";
import { signIn } from "../helpers/auth";
import { adminClient, createTestUser, deleteUsersByEmail, grantAccess, revokeAccess } from "../helpers/db";
import { openPage } from "../helpers/open-page";
import { fakePlayer } from "../helpers/player";

/** What a learner sees when a video ends. The rules themselves are in tests/unit/watch-end.test.ts. */

const db = () => adminClient();
const COURSE = "/courses/calm-mind";
type Lesson = { id: string; url: string; seconds: number };
let lessons: Lesson[];

const cleanup: Array<() => Promise<void>> = [];
test.beforeAll(async () => {
  const { data, error } = await db()
    .from("lessons")
    .select("id, duration_seconds")
    .like("bunny_video_id", "seed-video-2-%")
    .order("position");
  if (error) throw error;
  lessons = data.map((l) => ({ id: l.id, url: `${COURSE}/lessons/${l.id}`, seconds: l.duration_seconds }));
});
test.beforeEach(async ({ page }) => {
  await page.route(/mediadelivery\.net/, (route) => route.fulfill({ body: "" }));
});
test.afterEach(async () => {
  for (const fn of cleanup.splice(0)) await fn();
});

async function learner(page: Page, access = true) {
  const user = await createTestUser();
  if (access) await grantAccess(user.id);
  cleanup.push(async () => {
    await db().from("certificates").delete().eq("user_id", user.id);
    await revokeAccess(user.id);
    await deleteUsersByEmail([user.email]);
  });
  await signIn(page, user.email);
  return user;
}

/**
 * Progress for lessons 1, 2, 3...: how many seconds are missing at the end of
 * each. 0 is finished. Lessons after the list were never opened. The last save
 * was long enough ago for the next report to count.
 */
async function watched(userId: string, missing: number[]) {
  const rows = missing.map((seconds, i) => ({
    user_id: userId,
    lesson_id: lessons[i].id,
    watched_until: lessons[i].seconds - seconds,
    last_position: lessons[i].seconds - seconds,
    seconds_watched: lessons[i].seconds - seconds,
    completed_at: seconds === 0 ? new Date().toISOString() : null,
    updated_at: new Date(Date.now() - 60_000).toISOString(),
  }));
  const { error } = await db().from("lesson_progress").insert(rows);
  if (error) throw error;
}

/** Opens a lesson and plays it to its end. */
async function finish(page: Page, lesson: Lesson, before?: () => Promise<void>) {
  const player = await fakePlayer(page);
  await openPage(page, lesson.url);
  await before?.();
  await player.emit("ended");
}

const upNext = (page: Page) => page.getByText(/^Up next in \d$/);
const playNow = (page: Page) => page.getByRole("button", { name: "Play now" });
const autoplay = (page: Page) => page.getByRole("switch", { name: "Autoplay" });

test("after 5 seconds the next lesson opens", async ({ page }) => {
  await learner(page);
  await finish(page, lessons[0]);
  await expect(page.getByText("Up next in 5")).toBeVisible();
  await expect(page.getByRole("main").getByRole("status")).toContainText("2. Breathing for the busy");
  await expect(page).toHaveURL(lessons[1].url, { timeout: 8000 });
  await expect(upNext(page)).toHaveCount(0);
  await expect(page.locator("iframe")).toHaveAttribute("src", /seed-video-2-2.*autoplay=true/);
});

test("Cancel stops it, and Play now goes at once, one lesson only", async ({ page }) => {
  await learner(page);
  await finish(page, lessons[0]);
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(upNext(page)).toHaveCount(0);
  await expect(playNow(page)).toHaveCount(0);
  await page.waitForTimeout(5500);
  await expect(page).toHaveURL(lessons[0].url);

  // Tapped as the countdown ends: still only the next lesson.
  await finish(page, lessons[0]);
  await expect(page.getByText("Up next in 1")).toBeVisible({ timeout: 6000 });
  await playNow(page).click();
  await expect(page).toHaveURL(lessons[1].url);
  await page.waitForTimeout(1500);
  await expect(page).toHaveURL(lessons[1].url);
  await page.goBack();
  await expect(page).toHaveURL(lessons[0].url);
});

test("Autoplay off: the same screen without a countdown, and the choice is remembered", async ({ page }) => {
  await learner(page);
  await openPage(page, lessons[0].url);
  await expect(autoplay(page)).toBeChecked();
  await autoplay(page).click();
  await expect(autoplay(page)).not.toBeChecked();
  await page.reload();
  await expect(autoplay(page)).not.toBeChecked();

  await finish(page, lessons[0]);
  await expect(playNow(page)).toBeVisible();
  await expect(page.getByText("Up next", { exact: true })).toBeVisible();
  await page.waitForTimeout(5500);
  await expect(page).toHaveURL(lessons[0].url);
  await playNow(page).click();
  await expect(page).toHaveURL(lessons[1].url);
});

test("with the browser's storage blocked, Autoplay is on and can still be switched", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("blocked", "SecurityError");
      },
    });
  });
  await learner(page);
  await openPage(page, lessons[0].url);
  await expect(autoplay(page)).toBeChecked();
  await autoplay(page).click();
  await expect(autoplay(page)).not.toBeChecked();
});

test("a locked next lesson: the unlock pop-up, no countdown", async ({ page }) => {
  await learner(page, false);
  await finish(page, lessons[0]);
  await expect(page.getByRole("dialog", { name: "Unlock every course" })).toContainText("2. Breathing for the busy");
  await expect(upNext(page)).toHaveCount(0);
});

test("the last lesson finishes the course: Get certificate opens it", async ({ page }) => {
  const user = await learner(page);
  await watched(user.id, [0, 0, 0, 10]);
  await finish(page, lessons[3]);
  await expect(page.getByText("Course complete")).toBeVisible();
  await expect(page.getByText("You finished all 4 lessons of Calm Mind")).toBeVisible();
  await page.getByRole("link", { name: "Get certificate" }).click();
  await expect(page).toHaveURL(/\/certificates\/CL/);
  await expect(page.getByRole("heading", { name: "Calm Mind" })).toBeVisible();
});

test("a finished course without a certificate number leads to My Courses", async ({ page }) => {
  const user = await learner(page);
  await watched(user.id, [0, 0, 0, 0]);
  await finish(page, lessons[3], async () => {
    // The save itself works, but its answer never arrives.
    await page.route(`**${lessons[3].url}`, (route) =>
      route.request().method() === "POST" ? route.abort() : route.continue(),
    );
  });
  await expect(page.getByText("Course complete")).toBeVisible();
  await expect(page.getByRole("link", { name: "Get certificate" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "My Courses" }).last()).toHaveAttribute("href", "/my-courses");
});

test("parts were skipped: says how many are left and opens the first at the missing part", async ({ page }) => {
  const user = await learner(page);
  await watched(user.id, [0, 100, 0, 10]);
  // Lesson 2 was skipped through: watched to 1:00, left at its middle.
  await db()
    .from("lesson_progress")
    .update({ watched_until: 60, last_position: 200 })
    .eq("user_id", user.id)
    .eq("lesson_id", lessons[1].id);
  await finish(page, lessons[3]);
  await expect(page.getByText("1 lesson left to get your certificate")).toBeVisible();
  await expect(page.getByText("Part of lesson 2 is not watched yet. Skipped parts don't count.")).toBeVisible();
  await expect(page.getByText("Course complete")).toHaveCount(0);

  const player = await fakePlayer(page);
  await page.getByRole("link", { name: "Watch lesson 2" }).click();
  await expect(page.locator("iframe")).toHaveAttribute("src", /seed-video-2-2/);
  await player.emit("play");
  expect(await player.position()).toBe(60);
});

test("the last save fails: the course is not called complete", async ({ page }) => {
  const user = await learner(page);
  await watched(user.id, [0, 0, 0, 10]);
  await finish(page, lessons[3], async () => {
    await page.route(`**${lessons[3].url}`, (route) =>
      route.request().method() === "POST" ? route.abort() : route.continue(),
    );
  });
  await expect(page.getByText("1 lesson left to get your certificate")).toBeVisible();
  await expect(page.getByText("Course complete")).toHaveCount(0);
});

test("saving the lesson does not restart the video", async ({ page }) => {
  await learner(page);
  await openPage(page, lessons[0].url);
  const src = await page.locator("iframe").getAttribute("src");
  await page.waitForTimeout(1100); // the signed address changes every second
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Saved", exact: true })).toBeVisible();
  await page.waitForTimeout(700);
  expect(await page.locator("iframe").getAttribute("src")).toBe(src);
});
