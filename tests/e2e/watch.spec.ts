import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { signIn } from "../helpers/auth";
import { adminClient, createTestUser, deleteUsersByEmail, grantAccess, revokeAccess } from "../helpers/db";
import { expectNotFound } from "../helpers/not-found";
import { openPage } from "../helpers/open-page";
import { fakePlayer } from "../helpers/player";

/**
 * Watch lesson. The Bunny embed is never really loaded: its host is stubbed,
 * and the tests assert on the iframe `src` only. Progress rules are covered by
 * tests/integration/progress-store.test.ts.
 */

const db = () => adminClient();
const VIJAYA_ID = "c0000000-0000-0000-0000-000000000001";
const PHONE = { width: 390, height: 844 };
const rows = (page: Page) => page.getByRole("list", { name: "Lessons" }).getByRole("listitem");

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

  test("a locked lesson shows the course picture and an unlock button, and leaks no video", async ({ page }) => {
    await learner(page, false, cleanup);
    const lesson = await lessonUrl(2);

    const response = await page.goto(lesson.url);
    const html = (await response?.text()) ?? "";
    expect(html).not.toContain("player.mediadelivery.net/embed");
    expect(html).not.toContain("token=");
    expect(html).not.toContain(lesson.videoId);

    await expect(page.getByRole("heading", { level: 1, name: "2. Vijaya in Ayurvedic texts" })).toBeVisible();
    await expect(page.getByText("This lesson is part of the All-Access Pass")).toBeVisible();
    await expect(page.getByRole("link", { name: "Unlock all for ₹199" })).toHaveAttribute("href", "/checkout");
    await expect(page.locator("iframe")).toHaveCount(0);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(rows(page).nth(1)).toContainText("Locked");
    await expect(page.getByText("Playing now")).toHaveCount(0);
  });

  test("the free preview plays, with an unlock button under it and the rest locked", async ({ page }) => {
    await learner(page, false, cleanup);
    await page.goto((await lessonUrl(1)).url);
    const src = await page.locator("iframe").getAttribute("src");
    expect(src).toMatch(/^https:\/\/player\.mediadelivery\.net\/embed\/local\/seed-video-1-1\?/);
    expect(src).toMatch(/[?&]token=[0-9a-f]{64}(&|$)/);
    expect(src).toMatch(/[?&]expires=\d{10}(&|$)/);
    await expect(page.getByRole("link", { name: "Unlock all for ₹199" })).toHaveAttribute("href", "/checkout");

    await expect(rows(page)).toHaveCount(4);
    await expect(rows(page).nth(0)).toContainText("Playing now");
    for (const i of [1, 2, 3]) await expect(rows(page).nth(i)).toContainText("Locked");
  });

  test("a locked row opens the pop-up and stays on the page", async ({ page }) => {
    await learner(page, false, cleanup);
    const lesson = await lessonUrl(1);
    await openPage(page, lesson.url);
    await rows(page).nth(2).getByRole("link").click();
    const popup = page.getByRole("dialog", { name: "Unlock every course" });
    await expect(popup).toContainText("3. Leaf, seed and flower is part of the All-Access Pass.");
    await expect(popup.getByRole("link", { name: "Unlock all for ₹199" })).toHaveAttribute("href", "/checkout");
    await popup.getByRole("button", { name: "Not now" }).click();
    await expect(popup).toBeHidden();
    await expect(page).toHaveURL(lesson.url);
    await expect(page.locator("iframe")).toBeVisible();

    // On a phone it sits at the bottom of the screen, as wide as the screen.
    await page.setViewportSize(PHONE);
    await rows(page).nth(2).getByRole("link").click();
    await expect
      .poll(async () => {
        const box = (await popup.boundingBox())!;
        return [box.x, box.width, Math.round(box.y + box.height)];
      })
      .toEqual([0, PHONE.width, PHONE.height]);
  });

  test("with access: nothing is locked, and rows say what was watched", async ({ page }) => {
    const user = await learner(page, true, cleanup);
    const [first, third] = await Promise.all([lessonUrl(1), lessonUrl(3)]);
    const { error } = await db().from("lesson_progress").insert({
      user_id: user.id,
      lesson_id: first.id,
      watched_until: 312,
      completed_at: new Date().toISOString(),
    });
    expect(error).toBeNull();
    await page.goto(third.url);
    await expect(page.locator("iframe")).toHaveAttribute("src", /embed\/local\/seed-video-1-3\?token=/);
    await expect(rows(page).nth(0)).toContainText("Watched");
    await expect(rows(page).nth(2)).toContainText("Playing now");
    await expect(rows(page).nth(1)).not.toContainText(/Watched|Playing now/);
    await expect(rows(page).getByText("Locked")).toHaveCount(0);
    await expect(page.getByRole("main").getByRole("link", { name: /Unlock/ })).toHaveCount(0);

    await rows(page).nth(1).getByRole("link").click();
    await expect(page).toHaveURL((await lessonUrl(2)).url);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("2. Vijaya in Ayurvedic texts");
  });

  test("phone: the video is as wide as the screen and stays while the rest scrolls", async ({ page }) => {
    await page.setViewportSize({ ...PHONE, height: 600 });
    await learner(page, true, cleanup);
    await page.goto((await lessonUrl(2)).url);
    await expect(page.getByRole("main")).toContainText("Vijaya Basics · Lesson 2 of 4");
    const video = page.locator("iframe");
    const top = (await video.boundingBox())!;
    expect(top).toMatchObject({ x: 0, width: PHONE.width });

    await page.evaluate(() => window.scrollTo(0, 400));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
    expect((await video.boundingBox())!.y).toBe(top.y);
  });

  test("computer: the video on the left, the lessons on the right", async ({ page }) => {
    await learner(page, true, cleanup);
    await page.goto((await lessonUrl(2)).url);
    const video = (await page.locator("iframe").boundingBox())!;
    const list = (await page.getByRole("list", { name: "Lessons" }).boundingBox())!;
    expect(list.x).toBeGreaterThanOrEqual(video.x + video.width);
    expect(video.width).toBeGreaterThan(list.width);
  });

  for (const [device, size] of [
    ["phone", PHONE],
    ["computer", { width: 1280, height: 800 }],
  ] as const) {
    test(`${device}: the description and the files open while the video keeps playing`, async ({ page }) => {
      await page.setViewportSize(size);
      await learner(page, true, cleanup);
      const { data } = await db().from("lessons").select("id").eq("bunny_video_id", "seed-video-2-2").single();
      await openPage(page, `/courses/calm-mind/lessons/${data!.id}`);
      const video = page.locator("iframe");
      await video.evaluate((el) => el.setAttribute("data-same", "yes"));

      const more = page.getByRole("button", { name: /more$/ });
      await more.click();
      const description = page.getByRole("dialog", { name: "Description" });
      await expect(description).toContainText("Three short breathing practices.");
      await expect(description).toContainText("About Calm Mind");
      await expect(description).toContainText("Simple daily practices for stress, sleep and mood.");
      await expect(description).toContainText("4 lessons · 28m · Certificate when you finish");
      if (device === "phone") {
        // Under the video, not over it.
        const videoBox = (await video.boundingBox())!;
        await expect
          .poll(async () => Math.round((await description.boundingBox())!.y))
          .toBe(Math.round(videoBox.y + videoBox.height));
      }
      await page.keyboard.press("Escape");
      await expect(description).toHaveCount(0);

      await page.getByRole("button", { name: "Resources" }).click();
      const files = page.getByRole("dialog", { name: "Resources" });
      await expect(files).toContainText("No resources for this course yet.");
      await files.getByRole("button", { name: "Close" }).click();
      await expect(files).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Resources" })).toBeFocused();
      await expect(video).toHaveAttribute("data-same", "yes");
    });
  }

  test("unknown and draft lessons are not found", async ({ page }) => {
    await learner(page, true, cleanup);
    const { data } = await db().from("lessons").select("id").eq("bunny_video_id", "seed-video-3-1").single();
    for (const id of ["99999999-9999-9999-9999-999999999999", "nope", data?.id]) {
      await expectNotFound(page, `/courses/vijaya-basics/lessons/${id}`, ["Draft lesson.", "seed-video-3-1"]);
    }
  });

  test("Share opens the phone's share menu, or copies the link where there is none", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await learner(page, false, cleanup);
    await openPage(page, (await lessonUrl(1)).url);
    await page.evaluate(() => Object.defineProperty(navigator, "share", { value: undefined, configurable: true }));
    await page.getByRole("button", { name: "Share" }).click();
    await expect(page.getByRole("button", { name: "Link copied" })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url());

    await page.reload();
    await page.evaluate(() => {
      const share = async (data: ShareData) => void Object.assign(window, { shared: data });
      Object.defineProperty(navigator, "share", { value: share, configurable: true });
    });
    await page.getByRole("button", { name: "Share" }).click();
    await expect
      .poll(() => page.evaluate(() => (window as never as { shared?: ShareData }).shared))
      .toEqual({ title: "1. What is Vijaya?", url: page.url() });
    await expect(page.getByRole("button", { name: "Share", exact: true })).toBeVisible();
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
    await page.getByRole("link", { name: "Cannalogic home" }).click();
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

test.describe("resources", () => {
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

  test("without access, a file opens the unlock pop-up", async ({ page }) => {
    const cleanupUser: Array<() => Promise<void>> = [];
    try {
      await learner(page, false, cleanupUser);
      await openPage(page, (await lessonUrl(1)).url);
      await page.getByRole("button", { name: "Resources" }).click();
      const list = page.getByRole("list", { name: "Resources" });
      await expect(list).toContainText("Daily Reflection Workbook");
      await expect(list).toContainText("PDF · 2.4 MB");
      await expect(list).not.toContainText("Draft Workbook");
      await list.getByRole("button", { name: "Unlock Daily Reflection Workbook" }).click();
      const modal = page.getByRole("dialog", { name: "Unlock every course" });
      await expect(modal).toBeVisible();
      await expect(modal).toContainText("Daily Reflection Workbook");
      // The file path is never sent to the page.
      expect(await page.content()).not.toContain(filePath);
    } finally {
      for (const fn of cleanupUser) await fn();
    }
  });

  test("with access, a tap fetches a short-lived signed URL that saves the file", async ({ page }) => {
    const cleanupUser: Array<() => Promise<void>> = [];
    try {
      await learner(page, true, cleanupUser);
      await openPage(page, (await lessonUrl(1)).url);
      await page.getByRole("button", { name: "Resources" }).click();
      // Offline download is on by default: the page goes to a signed URL that
      // asks the browser to save the file under its name.
      const signed = page.context().waitForEvent("request", (r) => r.url().includes("/storage/v1/object/sign/resources/"));
      const downloadPromise = page.waitForEvent("download");
      await page.getByRole("button", { name: "Download Daily Reflection Workbook" }).click();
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
