import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { signIn } from "../helpers/auth";
import { adminClient, createTestUser, deleteUsersByEmail, grantAccess, revokeAccess } from "../helpers/db";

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
  expect((await learnerPage.goto(`/courses/${courseSlug}`))?.status()).toBe(404);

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
  await page.goto(`/admin/content/courses/${courseId}`);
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
  await page.goto(`/admin/content/courses/${courseId}/lessons/new`);
  await expect(page.getByRole("heading", { name: "Upload Video & Resource" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save as Unpublished" })).toBeInViewport();
  await expect(page.getByRole("button", { name: "Publish Video" })).toBeInViewport();
  await expect(page.getByLabel("Topic / Course")).toHaveValue(COURSE);
  await expect(page.getByLabel("Topic / Course")).toHaveAttribute("readonly", "");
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

test("publishing waits for Bunny to finish encoding, then shows the duration", async ({ page }) => {
  await signIn(page, ADMIN);
  const tus = await fakeBunnyTus(page);
  await page.goto(`/admin/content/courses/${courseId}`);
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
  await expect(row).toContainText("Published");
  await expect(row).toContainText("Free Preview Active");
  const saved = await lessonByTitle("Level 1");
  expect(saved.duration_seconds).toBe(765);
  expect(saved.status).toBe("published");
});

test("a dropped connection during a video upload resumes", async ({ page }) => {
  await signIn(page, ADMIN);
  const tus = await fakeBunnyTus(page, { dropFirstPatch: true });
  await page.goto(`/admin/content/courses/${courseId}/lessons/new`);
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
  await page.goto(`/admin/content/courses/${courseId}`);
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
  await page.goto(`/admin/content/courses/${courseId}`);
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
  await page.goto(`/admin/content/courses/${courseId}`);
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

test("a 1 MB PDF resource assigned to the course shows in the learner's Resources tab", async ({ page }) => {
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
  await learnerPage.goto(`/courses/${courseSlug}/lessons/${lesson.id}`);
  await learnerPage.getByRole("tab", { name: /^Resources/ }).click();
  await expect(learnerPage.getByRole("list", { name: "Resources" })).toContainText("Small Worksheet");
});

test("a 20 MB PDF goes through the resumable upload and shows too", async ({ page }) => {
  await signIn(page, ADMIN);
  const resumable = page.waitForRequest((r) => r.url().includes("/storage/v1/upload/resumable"));

  await page.goto("/admin/content/resources/new");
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
  await learnerPage.goto(`/courses/${courseSlug}/lessons/${lesson.id}`);
  await learnerPage.getByRole("tab", { name: /^Resources/ }).click();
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

  await page.goto("/admin/content/resources/new");
  await page.getByLabel("Resource file").setInputFiles({ name: "huge.pdf", mimeType: "application/pdf", buffer: Buffer.from("x") });
  await expect(page.getByText("File must be 1 GB or smaller")).toBeVisible();
  await expect(page.getByText("Upload complete")).toHaveCount(0);
  expect(storage).toHaveLength(0);
});

test("a lesson's video file can be replaced from the course page", async ({ page }) => {
  await signIn(page, ADMIN);
  const tus = await fakeBunnyTus(page);
  const before = await lessonByTitle("Level 1");
  await page.goto(`/admin/content/courses/${courseId}`);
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
  await expect(page.getByLabel("Status", { exact: true })).toHaveValue("draft");

  // Publish it again once Bunny is done: the new length is stored.
  await setEncoding(after.bunny_video_id, 100, 300);
  await page.getByLabel("Status", { exact: true }).selectOption("published");
  await page.getByRole("button", { name: "Save Video" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Level 1" })).toContainText("5:00");
  const saved = await lessonByTitle("Level 1");
  expect(saved).toMatchObject({ status: "published", duration_seconds: 300 });
});

test("deleting a lesson deletes its Bunny video and the row", async ({ page }) => {
  await signIn(page, ADMIN);
  const lesson = await lessonByTitle("Level 2");
  expect((await bunnyState(lesson.bunny_video_id)).exists).toBe(true);

  await page.goto(`/admin/content/courses/${courseId}`);
  await page.getByRole("button", { name: "Delete Level 2" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete video" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Level 2" })).toHaveCount(0);

  const state = await bunnyState(lesson.bunny_video_id);
  expect(state.deleted).toBe(true);
  const { data } = await db().from("lessons").select("id").eq("id", lesson.id);
  expect(data).toEqual([]);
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
