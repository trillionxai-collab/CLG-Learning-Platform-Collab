import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { signIn } from "../helpers/auth";
import { adminClient, createTestUser, deleteUsersByEmail, grantAccess, revokeAccess } from "../helpers/db";
import { expectNotFound } from "../helpers/not-found";
import { openPage } from "../helpers/open-page";

/**
 * Admin content: library (AD2), course videos (AD2d), upload video (AD2b) and
 * upload resource (AD2c). Bunny's HTTP API is a local mock (tests/e2e/bunny-mock.mjs,
 * reached through BUNNY_API_BASE) and the browser's tus upload to Bunny is faked
 * with page.route. Files for Supabase Storage go to the real local stack.
 * Seed admin admin@test.local (password `password123`).
 */

const db = () => adminClient();
const ADMIN = "admin@test.local";
const COURSE = "Test Course";
const BUNNY_CONTROL = "http://127.0.0.1:4011/__control";
const MB = 1024 * 1024;

test.describe.configure({ mode: "serial" });
test.setTimeout(90_000);

let learnerContext: BrowserContext;
let learnerPage: Page;
let learnerUser: { id: string; email: string };
let courseId = "";
let courseSlug = "";
const uploadedPaths: string[] = [];
const thumbnailPaths: string[] = [];
const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

async function cleanCourses() {
  const { data } = await db().from("courses").select("id").like("title", `${COURSE}%`);
  const ids = (data ?? []).map((c) => c.id);
  if (ids.length === 0) return;
  await db().from("resources").delete().in("course_id", ids);
  await db().from("courses").delete().in("id", ids);
}

async function setEncoding(videoId: string, encodeProgress: number, length: number) {
  const res = await fetch(`${BUNNY_CONTROL}/${videoId}`, {
    method: "POST",
    body: JSON.stringify({ encodeProgress, length }),
  });
  expect(res.ok).toBe(true);
}

async function bunnyState(videoId: string): Promise<{ exists: boolean; deleted: boolean }> {
  return (await fetch(`${BUNNY_CONTROL}/${videoId}`)).json();
}

async function lessonByTitle(title: string) {
  const { data, error } = await db()
    .from("lessons")
    .select("id, bunny_video_id, position, status, duration_seconds, is_free_preview")
    .eq("course_id", courseId)
    .eq("title", title)
    .single();
  if (error) throw error;
  return data;
}

type TusLog = { creations: Array<Record<string, string>>; patches: number };

/** Plays Bunny's tus server in the browser. `dropFirstPatch` kills the first data request. */
async function fakeBunnyTus(page: Page, opts: { dropFirstPatch?: boolean } = {}): Promise<TusLog> {
  const log: TusLog = { creations: [], patches: 0 };
  const offsets = new Map<string, number>();
  const lengths = new Map<string, number>();
  let dropped = false;
  const cors = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "*",
    "Access-Control-Allow-Methods": "POST, PATCH, HEAD, GET, DELETE, OPTIONS",
    "Access-Control-Expose-Headers": "Location, Upload-Offset, Upload-Length, Tus-Resumable",
    "Tus-Resumable": "1.0.0",
  };

  await page.route(/^https:\/\/video\.bunnycdn\.com\/tusupload/, async (route) => {
    const request = route.request();
    const method = request.method();
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (method === "POST") {
      const id = randomUUID();
      offsets.set(id, 0);
      lengths.set(id, Number(request.headers()["upload-length"] ?? 0));
      log.creations.push(request.headers());
      return route.fulfill({
        status: 201,
        headers: { ...cors, Location: `https://video.bunnycdn.com/tusupload/${id}` },
      });
    }
    const id = new URL(request.url()).pathname.split("/").pop() ?? "";
    if (method === "HEAD") {
      return route.fulfill({
        status: 200,
        headers: { ...cors, "Upload-Offset": String(offsets.get(id) ?? 0), "Upload-Length": String(lengths.get(id) ?? 0) },
      });
    }
    if (method === "PATCH") {
      log.patches += 1;
      if (opts.dropFirstPatch && !dropped) {
        dropped = true;
        return route.abort("connectionreset");
      }
      const offset = Number(request.headers()["upload-offset"] ?? 0) + (request.postDataBuffer()?.length ?? 0);
      offsets.set(id, offset);
      return route.fulfill({ status: 204, headers: { ...cors, "Upload-Offset": String(offset) } });
    }
    return route.fulfill({ status: 405, headers: cors });
  });
  return log;
}

/** Keeps the learner's watch page offline: no request to Bunny's player. */
async function stubPlayer(page: Page) {
  await page.route(/(player|assets)\.mediadelivery\.net/, (route) =>
    route.fulfill({ contentType: route.request().resourceType() === "script" ? "text/javascript" : "text/html", body: "" }),
  );
}

async function learnerSignedIn(browser: Browser) {
  const user = await createTestUser();
  await grantAccess(user.id);
  learnerUser = user;
  learnerContext = await browser.newContext();
  learnerPage = await learnerContext.newPage();
  await stubPlayer(learnerPage);
  await signIn(learnerPage, user.email, user.password);
}

function courseRow(page: Page, title: string) {
  return page.getByRole("row").filter({ hasText: title });
}

const VIDEO = { name: "level.mp4", mimeType: "video/mp4", buffer: Buffer.from("not really a video") };

/** Fills AD2b up to the upload and waits until the tus upload is complete. */
async function uploadVideo(page: Page, title: string, opts: { freePreview?: boolean } = {}) {
  await page.getByLabel("Video Title").fill(title);
  await page.getByLabel("Description").fill(`About ${title}`);
  if (opts.freePreview) await page.getByLabel("Free Preview Video (Optional)").check();
  await page.getByLabel("Video file").setInputFiles(VIDEO);
  await expect(page.getByText("Upload complete (100%)")).toBeVisible();
}

// ---------------------------------------------------------------------------

test.beforeAll(async ({ browser }) => {
  await cleanCourses();
  await learnerSignedIn(browser);
});

test.afterAll(async () => {
  await cleanCourses();
  if (uploadedPaths.length) await db().storage.from("resources").remove(uploadedPaths);
  if (thumbnailPaths.length) await db().storage.from("thumbnails").remove(thumbnailPaths);
  await learnerContext?.close();
  if (learnerUser) {
    await revokeAccess(learnerUser.id);
    await deleteUsersByEmail([learnerUser.email]);
  }
});

test("a course starts as a draft the learner cannot see, and publishing shows it", async ({ page }) => {
  await signIn(page, ADMIN);
  await page.goto("/admin/content?tab=courses");
  await expect(page.getByRole("heading", { name: "Content Library" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Add Marketing" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /^Marketing/ })).toHaveCount(0);

  await page.getByRole("button", { name: "New Course" }).click();
  const dialog = page.getByRole("dialog", { name: "New Course" });
  await dialog.getByLabel("Title").fill(COURSE);
  await dialog.getByLabel("Description").fill("A course made by the e2e test");
  await dialog.getByLabel("Topic").fill("Test Topic");
  await dialog.getByRole("button", { name: "Save Course" }).click();

  // After saving we land on AD2d, Manage Course Videos.
  await expect(page.getByRole("heading", { name: "Manage Course Videos" })).toBeVisible();
  const { data } = await db().from("courses").select("id, slug, status").eq("title", COURSE).single();
  expect(data?.status).toBe("draft");
  expect(data?.slug).toBe("test-course");
  courseId = data!.id;
  courseSlug = data!.slug;

  await learnerPage.goto("/");
  await expect(learnerPage.getByText(COURSE)).toHaveCount(0);
  await expectNotFound(learnerPage, `/courses/${courseSlug}`, [COURSE]);

  // Publish from the Courses tab.
  await page.goto("/admin/content?tab=courses");
  await expect(courseRow(page, COURSE)).toContainText("0 video levels • 0 enrolled");
  await expect(courseRow(page, COURSE)).toContainText("Platform Pass");
  await expect(courseRow(page, COURSE)).toContainText("Disabled");
  await page.getByRole("switch", { name: `Publish ${COURSE}` }).click();
  await expect(page.getByRole("switch", { name: `Publish ${COURSE}` })).toBeChecked();

  await learnerPage.goto("/");
  await expect(learnerPage.getByText(COURSE).first()).toBeVisible();
});

test("clicking a course row opens its page; the Publish switch does not", async ({ page }) => {
  await signIn(page, ADMIN);
  await page.goto("/admin/content?tab=courses");
  await expect(page.getByRole("link", { name: "Manage Videos" })).toHaveCount(0);

  // The switch changes the status and stays on the library.
  const toggle = courseRow(page, COURSE).getByRole("switch", { name: `Publish ${COURSE}` });
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expect(page).toHaveURL(/\/admin\/content\?tab=courses$/);
  await toggle.click();
  await expect(toggle).toBeChecked();

  // Anywhere else on the row opens the course page: click the "Access" cell
  // where a mouse would (the row-wide link lies over it).
  const box = await courseRow(page, COURSE).getByText("Platform Pass").boundingBox();
  await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await expect(page).toHaveURL(new RegExp(`/admin/content/courses/${courseId}$`));
  await expect(page.getByRole("heading", { name: "Manage Course Videos" })).toBeVisible();
});

test("a second course with the same title gets a unique slug", async ({ page }) => {
  await signIn(page, ADMIN);
  await page.goto("/admin/content?tab=courses");
  await page.getByRole("button", { name: "New Course" }).click();
  const dialog = page.getByRole("dialog", { name: "New Course" });
  await dialog.getByLabel("Title").fill(COURSE);
  await dialog.getByLabel("Topic").fill("Test Topic");
  await dialog.getByRole("button", { name: "Save Course" }).click();
  await expect(page.getByRole("heading", { name: "Manage Course Videos" })).toBeVisible();

  const { data } = await db().from("courses").select("slug").eq("title", COURSE).order("created_at");
  expect(data?.map((c) => c.slug)).toEqual(["test-course", "test-course-2"]);
  await db().from("courses").delete().eq("slug", "test-course-2");
});

test("the course thumbnail is cropped to 16:9 and shown on Discover", async ({ page }) => {
  await signIn(page, ADMIN);
  await openPage(page, `/admin/content/courses/${courseId}`);
  await page.getByRole("button", { name: "Edit Course" }).click();
  const form = page.getByRole("dialog", { name: "Edit Course" });
  await form.getByLabel("Thumbnail").setInputFiles(fixture("wide.png"));
  const crop = page.getByRole("dialog", { name: "Crop image" });
  await crop.getByRole("button", { name: "Use this image" }).click();
  await expect(crop).toBeHidden();
  await expect(form.getByRole("img", { name: "Thumbnail" })).toBeVisible();
  await form.getByRole("button", { name: "Save Course" }).click();
  await expect(form).toBeHidden();

  const { data } = await db()
    .from("courses")
    .select("thumbnail_path, thumbnail_source_path")
    .eq("id", courseId)
    .single();
  thumbnailPaths.push(data!.thumbnail_path!, data!.thumbnail_source_path!);
  expect(data?.thumbnail_source_path).toBeTruthy();
  await learnerPage.goto("/");
  await expect(learnerPage.locator(`img[src*="${data!.thumbnail_path!.split("/")[1]}"]`).first()).toBeVisible();
});

test("upload video page matches AD2b", async ({ page }) => {
  await signIn(page, ADMIN);
  await fakeBunnyTus(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await openPage(page, `/admin/content/courses/${courseId}/lessons/new`);
  await expect(page.getByRole("heading", { name: "Upload Video & Resource" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save as Unpublished" })).toBeInViewport();
  await expect(page.getByRole("button", { name: "Publish Video" })).toBeInViewport();
  // Topic / Course is a dropdown of courses, set to this page's course.
  await expect(page.getByRole("combobox", { name: "Topic / Course" })).toHaveValue(courseId);
  await expect(page.getByLabel("Topic / Course").locator("option:checked")).toHaveText(COURSE);
  await expect(page.getByText("Drop a video or click to browse")).toBeVisible();
  const resources = page.getByRole("region", { name: "Lesson Resources (PDFs & Guides)" });
  await expect(resources).toContainText("Upload the video first to attach resources.");
  await expect(resources.getByRole("link")).toHaveCount(0);

  await uploadVideo(page, "AD2b Check");
  const card = page.getByRole("group", { name: "Selected file" });
  await expect(card).toContainText("level.mp4");
  await expect(card).toContainText("Upload complete (100%)");
  const lesson = await lessonByTitle("AD2b Check");
  const attach = resources.getByRole("link", { name: "Attach Resource" });
  await expect(attach).toHaveAttribute("href", `/admin/content/resources/new?courseId=${courseId}&lessonId=${lesson.id}`);
  await expect(attach).toHaveAttribute("target", "_blank");
  await db().from("lessons").delete().eq("id", lesson.id);
});

test("the course can be switched on the upload page until the upload starts", async ({ page }) => {
  const other = `${COURSE} Other`;
  const { data: course, error } = await db()
    .from("courses")
    .insert({ slug: `test-course-other-${randomUUID().slice(0, 8)}`, title: other, topic: "Test Topic", status: "draft" })
    .select("id")
    .single();
  if (error) throw error;

  await signIn(page, ADMIN);
  await fakeBunnyTus(page);
  await openPage(page, `/admin/content/courses/${courseId}/lessons/new`);
  const select = page.getByLabel("Topic / Course");
  await select.selectOption({ label: other });
  await uploadVideo(page, "Switched Course");
  await expect(select).toBeDisabled();

  const { data: lesson } = await db()
    .from("lessons")
    .select("id, course_id, bunny_video_id")
    .eq("title", "Switched Course")
    .single();
  expect(lesson?.course_id).toBe(course.id);
  const attach = page.getByRole("link", { name: "Attach Resource" });
  await expect(attach).toHaveAttribute("href", `/admin/content/resources/new?courseId=${course.id}&lessonId=${lesson!.id}`);

  await page.getByRole("button", { name: "Save as Unpublished" }).click();
  await expect(page).toHaveURL(`/admin/content/courses/${course.id}`);
  await expect(page.getByRole("listitem").filter({ hasText: "Switched Course" })).toBeVisible();
  await db().from("courses").delete().eq("id", course.id);
});

test("the lists show at once while Bunny is slow, and a silent Bunny does not break them", async ({ page }) => {
  // A lesson whose video Bunny still has, and answers for late.
  const created = await fetch("http://127.0.0.1:4011/library/local/videos", {
    method: "POST",
    headers: { AccessKey: "test" },
    body: JSON.stringify({ title: "Slow Video" }),
  });
  const { guid } = await created.json();
  const answer = (delayMs: number) =>
    fetch(`${BUNNY_CONTROL}/${guid}`, { method: "POST", body: JSON.stringify({ encodeProgress: 45, delayMs }) });
  const { data: course, error } = await db()
    .from("courses")
    .insert({ slug: `test-course-slow-${randomUUID().slice(0, 8)}`, title: `${COURSE} Slow`, topic: "Test Topic", status: "draft" })
    .select("id")
    .single();
  if (error) throw error;
  await db().from("lessons").insert({ course_id: course.id, position: 1, title: "Slow Video", bunny_video_id: guid });

  await signIn(page, ADMIN);
  for (const [path, row] of [
    ["/admin/content", page.getByRole("row").filter({ hasText: "Slow Video" })],
    [`/admin/content/courses/${course.id}`, page.getByRole("listitem").filter({ hasText: "Slow Video" })],
  ] as const) {
    await answer(3000);
    await page.goto(path, { waitUntil: "commit" });
    await expect(row).toContainText("Checking the video…");
    await expect(row).toContainText("Processing 45%");

    await answer(60_000);
    await page.goto(path, { waitUntil: "commit" });
    await expect(row).toContainText("Could not check the video", { timeout: 9000 });
  }

  await db().from("courses").delete().eq("id", course.id);
});

test("publishing waits for Bunny to finish encoding, then shows the duration", async ({ page }) => {
  await signIn(page, ADMIN);
  const tus = await fakeBunnyTus(page);
  await openPage(page, `/admin/content/courses/${courseId}`);
  await page.getByRole("link", { name: "Add Video" }).click();
  await expect(page.getByRole("heading", { name: "Upload Video" })).toBeVisible();

  await uploadVideo(page, "Level 1", { freePreview: true });

  // The browser sent Bunny's signed headers, for the video the server created.
  const lesson1 = await lessonByTitle("Level 1");
  expect(tus.creations).toHaveLength(1);
  expect(tus.creations[0].videoid).toBe(lesson1.bunny_video_id);
  expect(tus.creations[0].authorizationsignature).toMatch(/^[0-9a-f]{64}$/);
  expect(tus.creations[0].authorizationexpire).toMatch(/^\d+$/);
  expect(tus.creations[0].libraryid).toBeTruthy();
  expect(lesson1.status).toBe("draft");
  expect(lesson1.position).toBe(1);

  await setEncoding(lesson1.bunny_video_id, 40, 765);
  await page.getByRole("button", { name: "Publish Video" }).click();
  await expect(page.getByText("Video is still processing")).toBeVisible();
  expect((await lessonByTitle("Level 1")).status).toBe("draft");

  await setEncoding(lesson1.bunny_video_id, 100, 765);
  await page.getByRole("button", { name: "Publish Video" }).click();
  await expect(page.getByRole("heading", { name: "Manage Course Videos" })).toBeVisible();

  const row = page.getByRole("listitem").filter({ hasText: "Level 1" });
  await expect(row).toContainText("12:45");
  await expect(row.getByRole("switch", { name: "Publish Level 1" })).toBeChecked();
  await expect(row).toContainText("Published");
  await expect(row).toContainText("Free Preview Active");
  const saved = await lessonByTitle("Level 1");
  expect(saved.duration_seconds).toBe(765);
  expect(saved.status).toBe("published");
});

test("a dropped connection during a video upload resumes", async ({ page }) => {
  await signIn(page, ADMIN);
  const tus = await fakeBunnyTus(page, { dropFirstPatch: true });
  await openPage(page, `/admin/content/courses/${courseId}/lessons/new`);
  await uploadVideo(page, "Level 2");
  expect(tus.creations).toHaveLength(1); // one upload, continued
  expect(tus.patches).toBeGreaterThanOrEqual(2); // dropped once, then sent

  const lesson2 = await lessonByTitle("Level 2");
  expect(lesson2.position).toBe(2);
  await setEncoding(lesson2.bunny_video_id, 100, 300);
  await page.getByRole("button", { name: "Save as Unpublished" }).click();
  await expect(page.getByRole("heading", { name: "Manage Course Videos" })).toBeVisible();
  const row = page.getByRole("listitem").filter({ hasText: "Level 2" });
  await expect(row).toContainText("Unpublished");

  // The library's Publish switch applies the same rules.
  await page.goto("/admin/content");
  await expect(page.getByRole("row").filter({ hasText: "Level 2" })).toContainText("No attachments yet");
  await page.getByRole("switch", { name: "Publish Level 2" }).click();
  await expect(page.getByRole("switch", { name: "Publish Level 2" })).toBeChecked();
  expect((await lessonByTitle("Level 2")).duration_seconds).toBe(300);
});

test("marking lesson 2 as the free preview clears lesson 1", async ({ page }) => {
  await signIn(page, ADMIN);
  await openPage(page, `/admin/content/courses/${courseId}`);
  const one = page.getByRole("listitem").filter({ hasText: "Level 1" });
  const two = page.getByRole("listitem").filter({ hasText: "Level 2" });
  await expect(one).toContainText("Free Preview Active");

  await two.getByRole("button", { name: "Set as Free Preview" }).click();
  await expect(two).toContainText("Free Preview Active");
  await expect(one.getByRole("button", { name: "Set as Free Preview" })).toBeVisible();

  const { data } = await db().from("lessons").select("title, is_free_preview").eq("course_id", courseId).order("position");
  expect(data).toEqual([
    { title: "Level 1", is_free_preview: false },
    { title: "Level 2", is_free_preview: true },
  ]);

  const lesson2 = await lessonByTitle("Level 2");
  await expect(page.getByLabel("Selected Preview Video")).toHaveValue(lesson2.id);
  await expect(page.getByRole("option", { name: "2. Level 2 (05:00)" })).toBeAttached();
});

test("reordering lessons changes the order the learner sees", async ({ page }) => {
  await signIn(page, ADMIN);
  await openPage(page, `/admin/content/courses/${courseId}`);
  await page.getByRole("button", { name: "Move Level 2 up" }).click();
  await page.getByRole("button", { name: "Save Changes" }).click();
  await expect(page.getByText("Order saved")).toBeVisible();

  const { data } = await db().from("lessons").select("title").eq("course_id", courseId).order("position");
  expect(data?.map((l) => l.title)).toEqual(["Level 2", "Level 1"]);

  await learnerPage.goto(`/courses/${courseSlug}`);
  const lessons = learnerPage.getByRole("list", { name: "Lessons" }).getByRole("listitem");
  await expect(lessons.nth(0)).toContainText("Level 2");
  await expect(lessons.nth(1)).toContainText("Level 1");
});

test("course page matches AD2d", async ({ page }) => {
  await signIn(page, ADMIN);
  await page.setViewportSize({ width: 1280, height: 720 });
  await openPage(page, `/admin/content/courses/${courseId}`);
  await expect(page.getByRole("heading", { name: "Manage Course Videos" })).toBeVisible();

  // The order is saved from the header.
  const save = page.getByRole("button", { name: "Save Changes" });
  await expect(save).toBeInViewport();
  await expect(save).toBeDisabled();
  const rows = page.getByRole("list", { name: "Course videos" }).getByRole("listitem");
  await expect(rows.nth(1)).toContainText("Level 1"); // the reorder test above put Level 2 first
  await page.getByRole("button", { name: "Move Level 1 up" }).click();
  await expect(save).toBeEnabled();
  await save.click();
  await expect(page.getByText("Order saved")).toBeVisible();
  await expect(save).toBeDisabled();

  // Free preview off: no video is the preview.
  const preview = page.getByRole("switch", { name: "Optional Free Preview Video" });
  await expect(preview).toBeChecked();
  await preview.click();
  await expect(preview).not.toBeChecked();
  await expect(page.getByText("Disabled • Only Platform Pass learners can watch")).toBeVisible();
  await expect.poll(async () => (await db().from("lessons").select("id").eq("course_id", courseId).eq("is_free_preview", true)).data?.length).toBe(0);
  await expect(page.getByRole("button", { name: "Set as Free Preview" })).toHaveCount(2);

  // On again: nothing is saved until a video is chosen.
  await preview.click();
  const select = page.getByLabel("Selected Preview Video");
  await expect(select).toHaveValue("");
  await select.selectOption({ label: "2. Level 2 (05:00)" });
  await expect(page.getByText("Enabled • Non-enrolled learners can preview")).toBeVisible();
  await expect.poll(async () => (await lessonByTitle("Level 2")).is_free_preview).toBe(true);
  const two = rows.filter({ hasText: "Level 2" });
  await expect(two.getByText("Free Preview", { exact: true })).toBeVisible();
  await expect(two.getByRole("button", { name: "Free Preview Active" })).toBeVisible();

  // Mobile: a shorter title and "Save Order".
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("heading", { name: "Course Videos", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save Order" })).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 720 });
});

test("a 1 MB PDF resource assigned to the course shows in the learner's Resources panel", async ({ page }) => {
  await signIn(page, ADMIN);
  const storageRequests: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/storage/v1/upload/resumable")) storageRequests.push(r.url());
  });

  await page.goto("/admin/content");
  await page.getByRole("link", { name: "Add Resource" }).click();
  await expect(page.getByRole("heading", { name: "Upload Resource" })).toBeVisible();
  await expect(page.getByText("up to 1 GB")).toBeVisible();
  await expect(page.getByText("50 MB")).toHaveCount(0);

  // Every resource belongs to a course, and offline download is on by default.
  await expect(page.getByRole("option", { name: /Standalone/ })).toHaveCount(0);
  await expect(page.getByRole("switch", { name: "Allow Offline Download" })).toBeChecked();
  await expect(page.getByRole("button", { name: "Publish Resource" })).toBeDisabled();

  await page.getByLabel("Resource Title").fill("Small Worksheet");
  await page.getByRole("radiogroup", { name: "Resource Type" }).getByRole("radio", { name: "Worksheet" }).click();
  await page.getByLabel("Assign to Topic / Course").selectOption({ label: COURSE });
  await page.getByLabel("Resource file").setInputFiles({
    name: "small.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(MB)]),
  });
  await expect(page.getByText("Upload complete (100%)")).toBeVisible();
  await page.getByRole("button", { name: "Publish Resource" }).click();

  await expect(page.getByRole("heading", { name: "Content Library" })).toBeVisible();
  const { data } = await db().from("resources").select("*").eq("title", "Small Worksheet").single();
  expect(data).toMatchObject({ course_id: courseId, type: "worksheet", status: "published", file_name: "small.pdf", allow_download: true });
  expect(data?.size_bytes).toBe(MB + 9);
  expect(data?.file_path).toMatch(new RegExp(`^${courseId}/[0-9a-f-]{36}\\.pdf$`));
  uploadedPaths.push(data!.file_path);
  expect(storageRequests).toHaveLength(0); // small files use the plain upload

  await page.goto("/admin/content?tab=resources");
  await expect(courseRow(page, "Small Worksheet")).toContainText("small.pdf • 1 MB");

  const lesson = await lessonByTitle("Level 1");
  await openPage(learnerPage, `/courses/${courseSlug}/lessons/${lesson.id}`);
  await learnerPage.getByRole("button", { name: "Resources", exact: true }).click();
  await expect(learnerPage.getByRole("list", { name: "Resources" })).toContainText("Small Worksheet");
});

test("a video row names its resources and each opens its Edit page", async ({ page }) => {
  const lesson = await lessonByTitle("Level 1");
  const rows = ["Breathing Sheet", "Calm Poster", "Sleep Audio"].map((title, i) => ({
    course_id: courseId,
    lesson_id: lesson.id,
    title,
    type: ["worksheet", "poster", "audio"][i],
    file_path: `${courseId}/row-test-${i}.png`,
    file_name: `row-test-${i}.png`,
    size_bytes: 100,
  }));
  const { data: added, error } = await db().from("resources").insert(rows).select("id");
  if (error) throw error;
  try {
    await signIn(page, ADMIN);
    await openPage(page, `/admin/content/courses/${courseId}`);
    const row = page.getByRole("listitem").filter({ hasText: "Level 1" });
    // Two by name and type (A to Z), the rest as "+1 more"; no "PDF" guess for a .png.
    await expect(row).toContainText("Breathing Sheet(Worksheet)");
    await expect(row).toContainText("Calm Poster(Awareness Poster)");
    await expect(row).not.toContainText("Sleep Audio");
    await expect(row.getByRole("link", { name: "+1 more" })).toHaveAttribute("href", "#resources");

    await row.getByRole("link", { name: /Breathing Sheet/ }).click();
    await expect(page.getByLabel("Resource Title")).toHaveValue("Breathing Sheet");
    expect(new URL(page.url()).searchParams.get("returnTo")).toBe(`/admin/content/courses/${courseId}`);
  } finally {
    await db().from("resources").delete().in("id", added!.map((r) => r.id));
  }
});

test("a 20 MB PDF goes through the resumable upload and shows too", async ({ page }) => {
  await signIn(page, ADMIN);
  const resumable = page.waitForRequest((r) => r.url().includes("/storage/v1/upload/resumable"));

  await openPage(page, "/admin/content/resources/new");
  await page.getByLabel("Resource Title").fill("Big Guide");
  await page.getByLabel("Assign to Topic / Course").selectOption({ label: COURSE });
  await page.getByLabel("Resource file").setInputFiles({
    name: "big.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(20 * MB)]),
  });
  await resumable;
  await expect(page.getByText("Upload complete (100%)")).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Publish Resource" }).click();
  await expect(page.getByRole("heading", { name: "Content Library" })).toBeVisible();

  const { data } = await db().from("resources").select("file_path, size_bytes").eq("title", "Big Guide").single();
  expect(data?.size_bytes).toBe(20 * MB + 9);
  uploadedPaths.push(data!.file_path);

  const lesson = await lessonByTitle("Level 1");
  await openPage(learnerPage, `/courses/${courseSlug}/lessons/${lesson.id}`);
  await learnerPage.getByRole("button", { name: "Resources", exact: true }).click();
  await expect(learnerPage.getByRole("list", { name: "Resources" })).toContainText("Big Guide");
  await expect(learnerPage.getByRole("list", { name: "Resources" })).toContainText("Small Worksheet");
});

test("a file over 1 GB is rejected in the browser", async ({ page }) => {
  // Pretend one file is 1 GB + 1 byte instead of making one.
  await page.addInitScript(() => {
    const size = Object.getOwnPropertyDescriptor(Blob.prototype, "size")!;
    Object.defineProperty(Blob.prototype, "size", {
      get() {
        return (this as File).name === "huge.pdf" ? 1024 * 1024 * 1024 + 1 : size.get!.call(this);
      },
    });
  });
  await signIn(page, ADMIN);
  // Uploads only: pages may still be loading public thumbnails from Storage.
  const storage: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/storage/v1/") && r.method() !== "GET") storage.push(r.url());
  });

  await openPage(page, "/admin/content/resources/new");
  await page.getByLabel("Resource file").setInputFiles({ name: "huge.pdf", mimeType: "application/pdf", buffer: Buffer.from("x") });
  await expect(page.getByText("File must be 1 GB or smaller")).toBeVisible();
  await expect(page.getByText("Upload complete")).toHaveCount(0);
  expect(storage).toHaveLength(0);
});

test("a lesson's video file can be replaced from the course page", async ({ page }) => {
  await signIn(page, ADMIN);
  const tus = await fakeBunnyTus(page);
  const before = await lessonByTitle("Level 1");
  await openPage(page, `/admin/content/courses/${courseId}`);
  await page.getByRole("button", { name: "Edit Level 1" }).click();
  const videoFile = page.getByRole("group", { name: "Video file" });
  await expect(videoFile).toContainText("Video ready • 12:45");

  await videoFile.getByRole("button", { name: "Replace video" }).click();
  await videoFile.getByLabel("Video file").setInputFiles(VIDEO);
  await expect(videoFile).toContainText("New video uploaded");
  expect(tus.creations).toHaveLength(1);

  const after = await lessonByTitle("Level 1");
  expect(after.bunny_video_id).not.toBe(before.bunny_video_id);
  expect(tus.creations[0].videoid).toBe(after.bunny_video_id);
  expect(after.status).toBe("draft"); // published again once Bunny has processed it
  expect((await bunnyState(before.bunny_video_id)).deleted).toBe(true);
  const row = page.getByRole("listitem").filter({ hasText: "Level 1" });
  await expect(row.getByRole("switch", { name: "Publish Level 1" })).not.toBeChecked();
  await expect(row).toContainText("Processing 0%");
  await expect(row.getByRole("button", { name: "Level 1: no finished video yet" })).toBeDisabled();

  // Save & Publish while Bunny still works: the details are saved, the video stays unpublished.
  await page.getByLabel("Video Title").fill("Level 1");
  await page.getByLabel("Description").fill("Edited while processing");
  await page.getByRole("button", { name: "Save & Publish" }).click();
  await expect(page.getByText("Saved, but not published yet: Video is still processing.")).toBeVisible();
  expect(await lessonByTitle("Level 1")).toMatchObject({ status: "draft" });
  const { data: edited } = await db().from("lessons").select("description").eq("id", after.id).single();
  expect(edited?.description).toBe("Edited while processing");

  // Once Bunny is done, Save & Publish publishes and stores the new length.
  await setEncoding(after.bunny_video_id, 100, 300);
  await page.getByRole("button", { name: "Save & Publish" }).click();
  await expect(row).toContainText("5:00");
  await expect(row.getByRole("switch", { name: "Publish Level 1" })).toBeChecked();
  await expect(page.getByRole("button", { name: "Save & Publish" })).toHaveCount(0);
  const saved = await lessonByTitle("Level 1");
  expect(saved).toMatchObject({ status: "published", duration_seconds: 300 });
});

test("Save Video keeps the status and the row switch publishes and unpublishes", async ({ page }) => {
  await signIn(page, ADMIN);
  await openPage(page, `/admin/content/courses/${courseId}`);
  const row = page.getByRole("listitem").filter({ hasText: "Level 1" });
  const toggle = row.getByRole("switch", { name: "Publish Level 1" });
  await expect(toggle).toBeChecked();

  await page.getByRole("button", { name: "Edit Level 1" }).click();
  await expect(page.getByLabel("Status", { exact: true })).toHaveCount(0);
  await page.getByLabel("Description").fill("Saved without touching the status");
  await page.getByRole("button", { name: "Save Video" }).click();
  await expect(page.getByLabel("Video Title")).toHaveCount(0);
  expect((await lessonByTitle("Level 1")).status).toBe("published");

  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expect(row).toContainText("Unpublished");
  expect((await lessonByTitle("Level 1")).status).toBe("draft");
  await toggle.click();
  await expect(toggle).toBeChecked();
  expect((await lessonByTitle("Level 1")).status).toBe("published");
});

test("a saved video can be moved to another course from Edit Video", async ({ page }) => {
  const target = `${COURSE} Move Target`;
  const course = await db()
    .from("courses")
    .insert({ slug: `test-course-move-${randomUUID().slice(0, 8)}`, title: target, topic: "Test Topic", status: "draft" })
    .select("id")
    .single();
  if (course.error) throw course.error;
  const lesson = await db()
    .from("lessons")
    .insert({ course_id: courseId, title: "Mover", bunny_video_id: `move-${randomUUID()}`, position: 99, duration_seconds: 60 })
    .select("id")
    .single();
  if (lesson.error) throw lesson.error;

  await signIn(page, ADMIN);
  await openPage(page, `/admin/content/courses/${courseId}?edit=${lesson.data.id}`);
  await page.getByLabel("Topic / Course").selectOption({ label: target });
  await expect(page.getByText(`Saving moves this video to the end of ${target}, with its attached resources.`)).toBeVisible();
  await page.getByRole("button", { name: "Save Video" }).click();

  await expect(page).toHaveURL(`/admin/content/courses/${course.data.id}`);
  await expect(page.getByRole("listitem").filter({ hasText: "Mover" })).toBeVisible();
  const { data: moved } = await db().from("lessons").select("course_id, position").eq("id", lesson.data.id).single();
  expect(moved).toEqual({ course_id: course.data.id, position: 1 });
  await openPage(page, `/admin/content/courses/${courseId}`);
  await expect(page.getByRole("listitem").filter({ hasText: "Mover" })).toHaveCount(0);
  await db().from("courses").delete().eq("id", course.data.id);
});

test("an admin can play a video from the course page and the Videos tab", async ({ page }) => {
  await signIn(page, ADMIN);
  await stubPlayer(page);
  const lesson = await lessonByTitle("Level 1");
  await openPage(page, `/admin/content/courses/${courseId}`);
  await page.getByRole("button", { name: "Play Level 1", exact: true }).click();
  const player = page.getByRole("dialog", { name: "Level 1" });
  await expect(player.locator("iframe")).toHaveAttribute(
    "src",
    new RegExp(`^https://player\\.mediadelivery\\.net/embed/[^/]+/${lesson.bunny_video_id}\\?token=[0-9a-f]{64}&expires=\\d+$`),
  );
  await player.getByRole("button", { name: "Close" }).click();
  await expect(player).toBeHidden();

  await page.goto("/admin/content?tab=videos");
  await page.getByRole("button", { name: "Play Level 1", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Level 1" }).locator("iframe")).toBeVisible();
});

test("deleting a lesson deletes its Bunny video and the row", async ({ page }) => {
  await signIn(page, ADMIN);
  const lesson = await lessonByTitle("Level 2");
  expect((await bunnyState(lesson.bunny_video_id)).exists).toBe(true);

  await openPage(page, `/admin/content/courses/${courseId}`);
  await page.getByRole("button", { name: "Delete Level 2" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete video" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Level 2" })).toHaveCount(0);

  const state = await bunnyState(lesson.bunny_video_id);
  expect(state.deleted).toBe(true);
  const { data } = await db().from("lessons").select("id").eq("id", lesson.id);
  expect(data).toEqual([]);
});

test("an Unpublished course can be deleted with its Bunny videos and certificates stay valid; a published one cannot", async ({ page }) => {
  const title = `${COURSE} Delete Me`;
  const { data: course } = await db()
    .from("courses")
    .insert({ slug: `test-course-delete-${randomUUID().slice(0, 8)}`, title, topic: "Test Topic", status: "published" })
    .select("id")
    .single();
  const created = await fetch("http://127.0.0.1:4011/library/1/videos", {
    method: "POST",
    headers: { AccessKey: "test" },
    body: JSON.stringify({ title: "Doomed" }),
  });
  const { guid } = (await created.json()) as { guid: string };
  await db().from("lessons").insert({ course_id: course!.id, position: 1, title: "Doomed", bunny_video_id: guid });
  const credentialId = `CL-CERT-E2E-${randomUUID().slice(0, 8)}`;
  await db().from("certificates").insert({
    user_id: learnerUser.id,
    course_id: course!.id,
    credential_id: credentialId,
    name_on_certificate: "E2E User",
    course_title: title,
    lesson_count: 1,
    duration_seconds: 60,
  });

  await signIn(page, ADMIN);
  await openPage(page, `/admin/content/courses/${course!.id}`);
  const visibility = page.getByRole("region", { name: "Course visibility" });
  await expect(visibility).toContainText("Learners can see this course");
  await expect(visibility.getByRole("button", { name: "Delete Course" })).toHaveCount(0);

  await visibility.getByRole("switch", { name: `Publish ${title}` }).click();
  await expect(visibility).toContainText("Hidden from learners until published");
  await visibility.getByRole("button", { name: "Delete Course" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete this course?" });
  await expect(dialog).toContainText("1 video (also deleted from Bunny)");
  await expect(dialog).toContainText("Certificates learners already earned stay valid.");
  await dialog.getByRole("button", { name: "Delete course" }).click();

  await expect(page).toHaveURL(/\/admin\/content\?tab=courses$/);
  await expect(page.getByRole("row").filter({ hasText: title })).toHaveCount(0);
  const { data: left } = await db().from("courses").select("id").eq("id", course!.id);
  expect(left).toEqual([]);
  expect((await bunnyState(guid)).deleted).toBe(true);

  // The learner's certificate is still there and still opens, with its own title.
  const { data: cert } = await db().from("certificates").select("course_id").eq("credential_id", credentialId).single();
  expect(cert?.course_id).toBeNull();
  await learnerPage.goto(`/certificates/${credentialId}`);
  await expect(learnerPage.getByRole("region", { name: "Certificate" })).toContainText(title);
});

test("a learner calling saveCourse directly gets an error and changes nothing", async ({ browser, page }) => {
  await signIn(page, ADMIN);

  // Record the admin's own saveCourse call (action id and payload) from the UI.
  const saved = page.waitForRequest((r) => r.method() === "POST" && !!r.headers()["next-action"]);
  await page.goto("/admin/content?tab=courses");
  await page.getByRole("button", { name: "New Course" }).click();
  const dialog = page.getByRole("dialog", { name: "New Course" });
  await dialog.getByLabel("Title").fill(`${COURSE} Original`);
  await dialog.getByLabel("Topic").fill("Test Topic");
  await dialog.getByRole("button", { name: "Save Course" }).click();
  const request = await saved;
  const headers = { "next-action": request.headers()["next-action"], "content-type": request.headers()["content-type"] ?? "text/plain;charset=UTF-8" };
  const url = request.url();
  const payload = request.postData() ?? "";
  expect(payload).toContain(`${COURSE} Original`);
  await expect(page.getByRole("heading", { name: "Manage Course Videos" })).toBeVisible();

  const count = async (title: string) => {
    const { count: n } = await db().from("courses").select("*", { count: "exact", head: true }).eq("title", title);
    return n ?? 0;
  };

  // Control: the same call with the admin's cookies works, so the replay is valid.
  const asAdmin = await page.request.post(url, { headers, data: payload.replace(`${COURSE} Original`, `${COURSE} Replay`) });
  expect(asAdmin.status()).toBe(200);
  expect(await asAdmin.text()).toContain('"ok":true');
  expect(await count(`${COURSE} Replay`)).toBe(1);

  // A learner (with a paid platform pass) gets nothing.
  const asLearner = await learnerContext.request.post(url, { headers, data: payload.replace(`${COURSE} Original`, `${COURSE} Hacked`) });
  expect(await asLearner.text()).not.toContain('"ok":true');
  expect(await count(`${COURSE} Hacked`)).toBe(0);

  // And so does a signed-out caller.
  const anonymous = await (await browser.newContext()).request.post(url, {
    headers,
    data: payload.replace(`${COURSE} Original`, `${COURSE} Anon`),
    maxRedirects: 0,
  });
  expect(await anonymous.text()).not.toContain('"ok":true');
  expect(await count(`${COURSE} Anon`)).toBe(0);
});
