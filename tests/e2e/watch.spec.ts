import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { signIn } from "../helpers/auth";
import { adminClient, createTestUser, deleteUsersByEmail, grantAccess, revokeAccess } from "../helpers/db";
import { expectNotFound } from "../helpers/not-found";
import { fakePlayer } from "../helpers/player";

/**
 * Watch lesson. The Bunny embed is never really loaded: its host is stubbed,
 * and the tests assert on the iframe `src` only. Progress rules are covered by
 * tests/integration/progress-store.test.ts.
 */

const db = () => adminClient();
const VIJAYA_ID = "c0000000-0000-0000-0000-000000000001";

async function lessonUrl(position: number): Promise<{ url: string; id: string; videoId: string }> {
  const videoId = `seed-video-1-${position}`;
  const { data, error } = await db().from("lessons").select("id").eq("bunny_video_id", videoId).single();
  if (error) throw error;
  return { url: `/courses/vijaya-basics/lessons/${data.id}`, id: data.id, videoId };
}

/** Keeps the page offline: no request to Bunny's player or Player.js. */
async function stubBunny(page: Page) {
  await page.route(/(player|assets)\.mediadelivery\.net/, (route) =>
    route.fulfill({ contentType: route.request().resourceType() === "script" ? "text/javascript" : "text/html", body: "" }),
  );
}

/** A signed-in learner, with or without platform access; cleaned up after the test. */
async function learner(page: Page, access: boolean, cleanup: Array<() => Promise<void>>) {
  const user = await createTestUser();
  if (access) await grantAccess(user.id);
  cleanup.push(async () => {
    await revokeAccess(user.id);
    await deleteUsersByEmail([user.email]);
  });
  await stubBunny(page);
  await signIn(page, user.email);
  return user;
}

test.describe("watch lesson", () => {
  const cleanup: Array<() => Promise<void>> = [];
  test.afterEach(async () => {
    for (const fn of cleanup.splice(0)) await fn();
  });

  test("a locked lesson shows the unlock modal and leaks no embed URL", async ({ page }) => {
    await learner(page, false, cleanup);
    const lesson = await lessonUrl(2);

    const response = await page.goto(lesson.url);
    const html = (await response?.text()) ?? "";
    expect(html).not.toContain("player.mediadelivery.net/embed");
    expect(html).not.toContain("token=");
    expect(html).not.toContain(lesson.videoId);
    await expect(page.locator("iframe")).toHaveCount(0);

    const modal = page.getByRole("dialog", { name: "Platform Access Required" });
    await expect(modal).toBeVisible();
    await expect(modal).toContainText("2. Vijaya in Ayurvedic texts");
    await expect(modal.getByRole("link", { name: "Unlock All (₹199)" })).toHaveAttribute("href", "/checkout");
    await modal.getByRole("button", { name: "Cancel" }).click();
    await expect(modal).toBeHidden();
    // Still no player behind it.
    await expect(page.locator("iframe")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "2. Vijaya in Ayurvedic texts" })).toBeVisible();
  });

  test("the free preview plays with a signed embed", async ({ page }) => {
    await learner(page, false, cleanup);
    const lesson = await lessonUrl(1);

    await page.goto(lesson.url);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const src = await page.locator("iframe").getAttribute("src");
    expect(src).toMatch(/^https:\/\/player\.mediadelivery\.net\/embed\/local\/seed-video-1-1\?/);
    expect(src).toMatch(/[?&]token=[0-9a-f]{64}(&|$)/);
    expect(src).toMatch(/[?&]expires=\d{10}(&|$)/);

    // The playlist marks what is open and what is locked.
    const playlist = page.getByRole("list", { name: "Lessons" });
    await expect(playlist.getByRole("listitem")).toHaveCount(4);
    await expect(playlist.getByRole("listitem").nth(0)).toContainText("Playing now");
    for (const i of [1, 2, 3]) await expect(playlist.getByRole("listitem").nth(i)).toContainText("Locked");
  });

  test("a learner with access plays any lesson and sees an open playlist", async ({ page }) => {
    await learner(page, true, cleanup);
    const lesson = await lessonUrl(3);

    await page.goto(lesson.url);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator("iframe")).toHaveAttribute("src", /embed\/local\/seed-video-1-3\?token=/);
    await expect(page.getByRole("list", { name: "Lessons" }).getByText("Locked")).toHaveCount(0);
  });

  test("unknown and draft lessons are not found", async ({ page }) => {
    await learner(page, true, cleanup);
    const { data } = await db().from("lessons").select("id").eq("bunny_video_id", "seed-video-3-1").single();
    for (const id of ["99999999-9999-9999-9999-999999999999", "nope", data?.id]) {
      await expectNotFound(page, `/courses/vijaya-basics/lessons/${id}`, ["Draft lesson.", "seed-video-3-1"]);
    }
  });

  test("course page lessons link to the watch page; playlist links navigate", async ({ page }) => {
    await learner(page, false, cleanup);
    const lesson2 = await lessonUrl(2);
    await page.goto("/courses/vijaya-basics");
    await expect(page.getByRole("link", { name: /Vijaya in Ayurvedic texts/ })).toHaveAttribute("href", lesson2.url);

    const lesson1 = await lessonUrl(1);
    await page.goto(lesson1.url);
    await page.getByRole("link", { name: /Leaf, seed and flower/ }).click();
    await expect(page.getByRole("dialog", { name: "Platform Access Required" })).toBeVisible();
  });

  test("Share copies the lesson URL", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await learner(page, false, cleanup);
    const lesson = await lessonUrl(1);
    await page.goto(lesson.url);
    await page.getByRole("button", { name: "Share" }).click();
    await expect(page.getByRole("button", { name: "Link copied" })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url());
    await expect(page.getByRole("button", { name: /Views?$/ })).toHaveCount(0);
  });
});

test.describe("leaving a lesson", () => {
  const cleanup: Array<() => Promise<void>> = [];
  test.afterEach(async () => {
    for (const fn of cleanup.splice(0)) await fn();
  });

  const secondsWatched = async (userId: string, lessonId: string) => {
    const { data, error } = await db()
      .from("lesson_progress")
      .select("seconds_watched")
      .eq("user_id", userId)
      .eq("lesson_id", lessonId)
      .maybeSingle();
    if (error) throw error;
    return data?.seconds_watched ?? 0;
  };

  /** Plays to 0:09. The server only believes about real time, so this takes a few seconds. */
  async function playNineSeconds(page: Page, userId: string, lesson: { url: string; id: string }) {
    const player = await fakePlayer(page);
    await page.goto(lesson.url);
    await player.emit("play");
    await expect
      .poll(async () => (await db().from("lesson_progress").select("lesson_id").eq("user_id", userId)).data?.length)
      .toBe(1);
    await page.waitForTimeout(3_500);
    await player.emit("timeupdate", { seconds: 9 });
    return player;
  }

  test("while playing: the last seconds are kept, for a link and for a full page load", async ({ page }) => {
    const user = await learner(page, true, cleanup);
    const first = await lessonUrl(1);
    await playNineSeconds(page, user.id, first);
    expect(await secondsWatched(user.id, first.id)).toBe(0);
    await page.getByRole("link", { name: "Vijaya Basics" }).first().click();
    await expect.poll(() => secondsWatched(user.id, first.id)).toBeGreaterThanOrEqual(3);

    await db().from("lesson_progress").delete().eq("user_id", user.id);
    await playNineSeconds(page, user.id, first);
    await page.goto("/terms");
    await expect.poll(() => secondsWatched(user.id, first.id)).toBeGreaterThanOrEqual(3);
  });

  test("while paused: nothing is added", async ({ page }) => {
    const user = await learner(page, true, cleanup);
    const lesson = await lessonUrl(1);
    const player = await playNineSeconds(page, user.id, lesson);
    await player.emit("pause");
    await expect.poll(() => secondsWatched(user.id, lesson.id)).toBeGreaterThanOrEqual(3);
    const paused = await secondsWatched(user.id, lesson.id);

    const leaving: string[] = [];
    page.on("request", (request) => {
      if (request.url().endsWith("/api/progress")) leaving.push(request.url());
    });
    await page.waitForTimeout(1_500);
    await page.goto("/terms");
    await page.waitForTimeout(500);
    expect(leaving).toEqual([]);
    expect(await secondsWatched(user.id, lesson.id)).toBe(paused);
  });
});

test.describe("resources tab", () => {
  const cleanup: Array<() => Promise<void>> = [];
  let resourceId: string;
  const filePath = `e2e/${randomUUID()}.pdf`;

  test.beforeAll(async () => {
    cleanup.push(async () => {
      await db().from("resources").delete().eq("course_id", VIJAYA_ID).in("title", ["Daily Reflection Workbook", "Draft Workbook"]);
      await db().storage.from("resources").remove([filePath]);
    });
    const body = new Blob(["%PDF-1.1\n%%EOF\n"], { type: "application/pdf" });
    const upload = await db().storage.from("resources").upload(filePath, body, { contentType: "application/pdf" });
    if (upload.error) throw upload.error;
    const { data, error } = await db()
      .from("resources")
      .insert({
        course_id: VIJAYA_ID,
        title: "Daily Reflection Workbook",
        type: "pdf",
        file_path: filePath,
        file_name: "workbook.pdf",
        size_bytes: 2516582,
        status: "published",
      })
      .select("id")
      .single();
    if (error) throw error;
    resourceId = data.id;
    // A draft resource must not be listed.
    const draft = await db()
      .from("resources")
      .insert({
        course_id: VIJAYA_ID,
        title: "Draft Workbook",
        type: "pdf",
        file_path: filePath,
        file_name: "draft.pdf",
        size_bytes: 10,
        status: "draft",
      })
      .select("id")
      .single();
    if (draft.error) throw draft.error;
  });

  test.afterAll(async () => {
    for (const fn of cleanup.splice(0)) await fn();
  });

  test("without access, each resource says Unlock and opens the modal", async ({ page }) => {
    const cleanupUser: Array<() => Promise<void>> = [];
    try {
      await learner(page, false, cleanupUser);
      await page.goto((await lessonUrl(1)).url);
      await page.getByRole("tab", { name: "Resources (1)" }).click();
      const list = page.getByRole("list", { name: "Resources" });
      await expect(list).toContainText("Daily Reflection Workbook");
      await expect(list).toContainText("PDF • 2.4 MB");
      await expect(list).not.toContainText("Draft Workbook");
      await expect(list.getByRole("button", { name: "Open" })).toHaveCount(0);

      await list.getByRole("button", { name: "Unlock" }).click();
      const modal = page.getByRole("dialog", { name: "Platform Access Required" });
      await expect(modal).toBeVisible();
      await expect(modal).toContainText("Daily Reflection Workbook");
      // The file path is never sent to the page.
      expect(await page.content()).not.toContain(filePath);
    } finally {
      for (const fn of cleanupUser) await fn();
    }
  });

  test("with access, Download fetches a short-lived signed URL that saves the file", async ({ page }) => {
    const cleanupUser: Array<() => Promise<void>> = [];
    try {
      await learner(page, true, cleanupUser);
      await page.goto((await lessonUrl(1)).url);
      await page.getByRole("tab", { name: "Resources (1)" }).click();
      // Offline download is on by default: the page goes to a signed URL that
      // asks the browser to save the file under its name.
      const signed = page.context().waitForEvent("request", (r) => r.url().includes("/storage/v1/object/sign/resources/"));
      const downloadPromise = page.waitForEvent("download");
      await page.getByRole("button", { name: "Download", exact: true }).click();
      await downloadPromise;
      const url = (await signed).url();
      expect(url).toMatch(/token=/);
      expect(url).toMatch(/[?&]download=/);
      const response = await page.request.get(url);
      expect(response.status()).toBe(200);
      expect(resourceId).toBeTruthy();
    } finally {
      for (const fn of cleanupUser) await fn();
    }
  });
});
