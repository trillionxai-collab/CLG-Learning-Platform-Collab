import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { signIn } from "../helpers/auth";
import { adminClient, createTestUser, deleteUsersByEmail, grantAccess, revokeAccess } from "../helpers/db";
import { expectNotFound } from "../helpers/not-found";
import { openPage } from "../helpers/open-page";

/**
 * Edit and delete a resource (admin). Self-contained: it creates its own
 * published course with one published video and one resource (file and cover
 * made directly in local Storage), and removes them afterwards.
 * Seed admin admin@test.local (password `password123`).
 */

const db = () => adminClient();
const ADMIN = "admin@test.local";
const RUN = randomUUID().slice(0, 8);
const COURSE = `Resource Edit ${RUN}`;
const TITLE = `Safety Sheet ${RUN}`;
const NEW_TITLE = `Safety Sheet v2 ${RUN}`;
const POSTER = `Poster ${RUN}`;
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);
const pdf = (extra: string) => Buffer.from(`%PDF-1.4\n${extra}`);
const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

test.describe.configure({ mode: "serial" });
test.setTimeout(90_000);

let adminContext: BrowserContext;
let page: Page;
let learnerContext: BrowserContext;
let learnerPage: Page;
let learnerUser: { id: string; email: string; password: string };
let courseId = "";
let lessonId = "";
let resourceId = "";
let filePath = "";
let coverPath = "";
let coverSourcePath = "";
const created: { resources: string[]; thumbnails: string[] } = { resources: [], thumbnails: [] };

async function exists(bucket: "resources" | "thumbnails", path: string): Promise<boolean> {
  const slash = path.lastIndexOf("/");
  const { data, error } = await db().storage.from(bucket).list(path.slice(0, slash), { search: path.slice(slash + 1) });
  if (error) throw error;
  return data.some((o) => o.name === path.slice(slash + 1));
}

/** Paths of browser uploads to the thumbnails bucket, recorded from now on. */
function trackUploads(target: Page): string[] {
  const paths: string[] = [];
  target.on("request", (r) => {
    const match = /\/storage\/v1\/object\/thumbnails\/(.+)$/.exec(r.url());
    if (r.method() === "POST" && match) paths.push(decodeURIComponent(match[1]));
  });
  return paths;
}

/** Drops a file on `zone` the way a browser does: dragenter, dragover, drop. */
async function dropFile(target: Page, zone: Locator, file: { name: string; mimeType: string; buffer: Buffer }) {
  const dataTransfer = await target.evaluateHandle(
    ({ name, mimeType, base64 }) => {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const transfer = new DataTransfer();
      transfer.items.add(new File([bytes], name, { type: mimeType }));
      return transfer;
    },
    { name: file.name, mimeType: file.mimeType, base64: file.buffer.toString("base64") },
  );
  for (const type of ["dragenter", "dragover", "drop"]) await zone.dispatchEvent(type, { dataTransfer });
}

const fileZone = (target: Page) => target.getByText("Drop a new file or click to browse");
const imageZone = (target: Page) => target.getByText("Drop an image or click to browse");
const fileCard = (target: Page) => target.getByRole("group", { name: "Selected file" });

async function resourceRow() {
  const { data, error } = await db().from("resources").select("*").eq("id", resourceId).single();
  if (error) throw error;
  return data;
}

async function openLearnerResources() {
  await openPage(learnerPage, `/courses/${COURSE.toLowerCase().replaceAll(" ", "-")}/lessons/${lessonId}`);
  await learnerPage.getByRole("button", { name: "Resources", exact: true }).click();
  await expect(learnerPage.getByRole("dialog", { name: "Resources" })).toBeVisible();
  return learnerPage.getByRole("list", { name: "Resources" });
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000); // the first page compiles on demand in dev
  const course = await db()
    .from("courses")
    .insert({ slug: COURSE.toLowerCase().replaceAll(" ", "-"), title: COURSE, topic: "Test Topic", status: "published" })
    .select("id")
    .single();
  if (course.error) throw course.error;
  courseId = course.data.id;

  const lesson = await db()
    .from("lessons")
    .insert({ course_id: courseId, title: "Only Level", position: 1, bunny_video_id: `e2e-${randomUUID()}`, status: "published", duration_seconds: 60 })
    .select("id")
    .single();
  if (lesson.error) throw lesson.error;
  lessonId = lesson.data.id;

  filePath = `${courseId}/${randomUUID()}.pdf`;
  coverPath = `${courseId}/${randomUUID()}.png`;
  const file = await db().storage.from("resources").upload(filePath, pdf("original"), { contentType: "application/pdf" });
  if (file.error) throw file.error;
  const cover = await db().storage.from("thumbnails").upload(coverPath, PNG, { contentType: "image/png" });
  if (cover.error) throw cover.error;
  created.resources.push(filePath);
  created.thumbnails.push(coverPath);

  const resource = await db()
    .from("resources")
    .insert({
      course_id: courseId,
      title: TITLE,
      type: "pdf",
      description: "First version",
      file_path: filePath,
      file_name: "original.pdf",
      size_bytes: 17,
      cover_path: coverPath,
      status: "published",
    })
    .select("id")
    .single();
  if (resource.error) throw resource.error;
  resourceId = resource.data.id;

  // Sign in once: repeated sign-ins hit local GoTrue rate limits.
  adminContext = await browser.newContext();
  page = await adminContext.newPage();
  await signIn(page, ADMIN);

  learnerUser = await createTestUser();
  await grantAccess(learnerUser.id);
  learnerContext = await browser.newContext();
  learnerPage = await learnerContext.newPage();
  await learnerPage.route(/(player|assets)\.mediadelivery\.net/, (route) =>
    route.fulfill({ contentType: route.request().resourceType() === "script" ? "text/javascript" : "text/html", body: "" }),
  );
  await signIn(learnerPage, learnerUser.email, learnerUser.password);
});

test.afterAll(async () => {
  await db().from("resources").delete().eq("course_id", courseId);
  await db().from("courses").delete().eq("id", courseId); // lessons cascade
  if (created.resources.length) await db().storage.from("resources").remove(created.resources);
  if (created.thumbnails.length) await db().storage.from("thumbnails").remove(created.thumbnails);
  await adminContext?.close();
  await learnerContext?.close();
  if (learnerUser) {
    await revokeAccess(learnerUser.id);
    await deleteUsersByEmail([learnerUser.email]);
  }
});

test("the Resources tab links each row to its edit page", async () => {
  await page.goto("/admin/content?tab=resources");
  await page.getByRole("row").filter({ hasText: TITLE }).getByRole("link", { name: `Edit ${TITLE}` }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/content/resources/${resourceId}$`));
  await expect(page.getByRole("heading", { name: "Edit Resource" })).toBeVisible();
  await expect(page.getByLabel("Resource Title")).toHaveValue(TITLE);
  await expect(page.getByLabel("Description")).toHaveValue("First version");
  await expect(page.getByLabel("Assign to Topic / Course")).toHaveValue(courseId);
  // No status picker: the status stays as it is, and a published resource has no Save & Publish.
  await expect(page.getByLabel("Status")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Save & Publish" })).toHaveCount(0);
  await expect(fileCard(page)).toContainText("original.pdf");
  await expect(fileCard(page)).toContainText("PDF • 17 B");
});

test("an unknown or malformed id is not found and a learner is sent away", async () => {
  await expectNotFound(page, `/admin/content/resources/${randomUUID()}`);
  await expectNotFound(page, "/admin/content/resources/not-a-uuid");
  // A learner is sent away from the admin area.
  await learnerPage.goto(`/admin/content/resources/${resourceId}`);
  await expect(learnerPage).not.toHaveURL(/\/admin/);
  await expect(learnerPage.getByRole("heading", { name: "Edit Resource" })).toHaveCount(0);
});

test("a new resource from dropped files", async () => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openPage(page, `/admin/content/resources/new?courseId=${courseId}`);
  await expect(page.getByRole("heading", { name: "Upload Resource" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Publish Resource" })).toBeInViewport();

  await page.getByLabel("Resource Title").fill(POSTER);
  const types = page.getByRole("radiogroup", { name: "Resource Type" });
  await types.getByRole("radio", { name: "Awareness Poster" }).click();
  await expect(types.getByRole("radio", { name: "Awareness Poster" })).toHaveAttribute("aria-checked", "true");
  await expect(types.getByRole("radio", { name: "PDF Guide" })).toHaveAttribute("aria-checked", "false");
  await expect(page.getByRole("switch", { name: "Allow Offline Download" })).toBeChecked();

  await dropFile(page, fileZone(page), { name: "guide.pdf", mimeType: "application/pdf", buffer: pdf("guide") });
  await expect(fileCard(page)).toContainText("guide.pdf");
  await expect(fileCard(page)).toContainText("Upload complete (100%)");

  await dropFile(page, imageZone(page), { name: "wide.png", mimeType: "image/png", buffer: readFileSync(fixture("wide.png")) });
  const crop = page.getByRole("dialog", { name: "Crop image" });
  await crop.getByRole("button", { name: "Use this image" }).click();
  await expect(crop).toBeHidden();
  await expect(page.getByRole("img", { name: "Cover Preview" }).first()).toBeVisible();

  await page.getByRole("button", { name: "Publish Resource" }).click();
  await expect(page.getByRole("heading", { name: "Content Library" })).toBeVisible();
  const { data: row, error } = await db().from("resources").select("*").eq("title", POSTER).single();
  if (error) throw error;
  created.resources.push(row.file_path);
  created.thumbnails.push(row.cover_path!, row.cover_source_path!);
  expect(row).toMatchObject({ course_id: courseId, type: "poster", allow_download: true, status: "published", file_name: "guide.pdf" });
  expect(row.cover_path).toBeTruthy();
  // Leave the course with its one resource for the tests below.
  await db().from("resources").delete().eq("id", row.id);
});

test("a dropped file of the wrong type is refused", async () => {
  await openPage(page, `/admin/content/resources/new?courseId=${courseId}`);
  const storage: string[] = [];
  const record = (r: import("@playwright/test").Request) => {
    if (r.url().includes("/storage/v1/") && r.method() !== "GET") storage.push(r.url());
  };
  page.on("request", record);
  const url = page.url();

  await dropFile(page, fileZone(page), { name: "x.exe", mimeType: "application/x-msdownload", buffer: Buffer.from("MZ") });
  await expect(page.getByText("This file type isn't supported")).toHaveCount(1);
  await dropFile(page, imageZone(page), { name: "guide.pdf", mimeType: "application/pdf", buffer: pdf("x") });
  await expect(page.getByText("This file type isn't supported")).toHaveCount(2);

  await expect(page.getByRole("dialog", { name: "Crop image" })).toHaveCount(0);
  await expect(fileCard(page)).toHaveCount(0);
  expect(storage).toEqual([]);
  expect(page.url()).toBe(url);
  page.off("request", record);
});

test("mobile shows the file card first", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  try {
    await openPage(page, `/admin/content/resources/${resourceId}`);
    await expect(fileCard(page)).toBeVisible();
    const card = (await fileCard(page).boundingBox())!;
    const title = (await page.getByLabel("Resource Title").boundingBox())!;
    expect(card.y + card.height).toBeLessThanOrEqual(title.y);

    await openPage(page, `/admin/content/resources/new?courseId=${courseId}`);
    await expect(page.getByRole("button", { name: "Publish Now" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Save Unpublished" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Publish Resource" })).toBeHidden();
  } finally {
    await page.setViewportSize({ width: 1280, height: 720 });
  }
});

test("editing the title shows it to learners and keeps the file and cover", async () => {
  await openPage(page, `/admin/content/resources/${resourceId}`);
  await page.getByLabel("Resource Title").fill(NEW_TITLE);
  await page.getByLabel("Description").fill("Second version");
  await page.getByRole("button", { name: "Save Changes" }).click();
  await expect(page.getByRole("heading", { name: "Content Library" })).toBeVisible();

  const row = await resourceRow();
  expect(row).toMatchObject({ title: NEW_TITLE, description: "Second version", file_path: filePath, file_name: "original.pdf", cover_path: coverPath, status: "published" });
  expect(await exists("resources", filePath)).toBe(true);
  expect(await exists("thumbnails", coverPath)).toBe(true);

  const list = await openLearnerResources();
  await expect(list).toContainText(NEW_TITLE);
  await expect(list).not.toContainText(TITLE);
});

test("resources are managed from the course page", async () => {
  const coursePage = `/admin/content/courses/${courseId}`;
  const ATTACHED = `Level Notes ${RUN}`;
  await page.goto(coursePage);
  const section = page.getByRole("region", { name: "Resources" });
  const seeded = section.getByRole("row").filter({ hasText: NEW_TITLE });
  await expect(seeded).toContainText("Whole course");
  await expect(seeded).toContainText("Published");

  // "+ Add Resource" opens the form with the course chosen, and comes back.
  await section.getByRole("link", { name: "Add Resource" }).click();
  await expect(page.getByRole("heading", { name: "Upload Resource" })).toBeVisible();
  await expect(page.getByLabel("Assign to Topic / Course")).toHaveValue(courseId);
  await page.getByLabel("Resource Title").fill(ATTACHED);
  await page.getByLabel("Attach to a video (optional)").selectOption({ label: "Only Level" });
  await page.getByLabel("Resource file").setInputFiles({ name: "notes.pdf", mimeType: "application/pdf", buffer: pdf("notes") });
  await expect(fileCard(page)).toContainText("Upload complete (100%)");
  await page.getByRole("button", { name: "Publish Resource" }).click();
  await expect(page).toHaveURL(new RegExp(`${coursePage}$`));
  const added = section.getByRole("row").filter({ hasText: ATTACHED });
  await expect(added).toContainText("Only Level");
  const { data: row, error } = await db().from("resources").select("id, file_path, lesson_id").eq("title", ATTACHED).single();
  if (error) throw error;
  created.resources.push(row.file_path);
  expect(row.lesson_id).toBe(lessonId);

  // A video row's "Add resource" picks that video.
  await page.getByRole("link", { name: "Add resource to Only Level" }).click();
  await expect(page.getByLabel("Attach to a video (optional)")).toHaveValue(lessonId);
  await page.getByRole("link", { name: "Back to course videos" }).click();
  await expect(page).toHaveURL(new RegExp(`${coursePage}$`));

  // Edit from the course page returns there.
  await added.getByRole("link", { name: `Edit ${ATTACHED}` }).click();
  await expect(page.getByRole("heading", { name: "Edit Resource" })).toBeVisible();
  await page.getByLabel("Description").fill("Edited from the course page");
  await page.getByRole("button", { name: "Save Changes" }).click();
  await expect(page).toHaveURL(new RegExp(`${coursePage}$`));
  expect((await db().from("resources").select("description").eq("id", row.id).single()).data?.description).toBe(
    "Edited from the course page",
  );

  // The Publish switch in the section.
  await added.getByRole("switch", { name: `Publish ${ATTACHED}` }).click();
  await expect(added).toContainText("Unpublished");
  expect((await db().from("resources").select("status").eq("id", row.id).single()).data?.status).toBe("draft");

  // Delete from the course page: the row and its file go.
  await added.getByRole("button", { name: `Delete ${ATTACHED}` }).click();
  await page.getByRole("dialog", { name: "Delete this resource?" }).getByRole("button", { name: "Delete resource" }).click();
  await expect(page).toHaveURL(new RegExp(`${coursePage}$`));
  await expect(added).toHaveCount(0);
  expect((await db().from("resources").select("id").eq("id", row.id)).data).toEqual([]);
  expect(await exists("resources", row.file_path)).toBe(false);
});

test("turning off offline download shows Open to learners", async () => {
  let item = (await openLearnerResources()).getByRole("listitem").filter({ hasText: NEW_TITLE });
  await expect(item.getByRole("button", { name: "Download" })).toBeVisible();

  await openPage(page, `/admin/content/resources/${resourceId}`);
  const toggle = page.getByRole("switch", { name: "Allow Offline Download" });
  await expect(toggle).toBeChecked();
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await page.getByRole("button", { name: "Save Changes" }).click();
  await expect(page.getByRole("heading", { name: "Content Library" })).toBeVisible();
  expect((await resourceRow()).allow_download).toBe(false);

  item = (await openLearnerResources()).getByRole("listitem").filter({ hasText: NEW_TITLE });
  await expect(item.getByRole("button", { name: "Open" })).toBeVisible();
  await expect(item.getByRole("button", { name: "Download" })).toHaveCount(0);
});

test("replacing the file deletes the old object", async () => {
  await openPage(page, `/admin/content/resources/${resourceId}`);
  await page.getByLabel("Resource file").setInputFiles({ name: "replacement.pdf", mimeType: "application/pdf", buffer: pdf("replacement!") });
  await expect(page.getByText("Upload complete (100%)")).toBeVisible();
  await page.getByRole("button", { name: "Save Changes" }).click();
  await expect(page.getByRole("heading", { name: "Content Library" })).toBeVisible();

  const row = await resourceRow();
  expect(row.file_name).toBe("replacement.pdf");
  expect(row.file_path).not.toBe(filePath);
  expect(row.size_bytes).toBe(pdf("replacement!").length);
  created.resources.push(row.file_path);
  expect(await exists("resources", row.file_path)).toBe(true);
  expect(await exists("resources", filePath)).toBe(false);
  filePath = row.file_path;

  await page.goto("/admin/content?tab=resources");
  await expect(page.getByRole("row").filter({ hasText: NEW_TITLE })).toContainText("replacement.pdf");
});

test("replacing the cover crops it to 16:9, uploads only on save and deletes the old cover", async () => {
  await openPage(page, `/admin/content/resources/${resourceId}`);
  const uploads = trackUploads(page);
  await page.getByLabel("Cover Preview").setInputFiles(fixture("portrait.png"));
  const crop = page.getByRole("dialog", { name: "Crop image" });
  await expect(crop).toBeVisible();
  await crop.getByRole("button", { name: "Use this image" }).click();
  await expect(crop).toBeHidden();
  await expect(page.getByRole("img", { name: "Cover Preview" })).toBeVisible();
  expect(uploads).toEqual([]);

  await page.getByRole("button", { name: "Save Changes" }).click();
  await expect(page.getByRole("heading", { name: "Content Library" })).toBeVisible();
  expect(uploads).toHaveLength(2);

  const row = await resourceRow();
  created.thumbnails.push(row.cover_path!, row.cover_source_path!);
  expect(row.cover_path).not.toBe(coverPath);
  expect(row.cover_source_path).toBeTruthy();
  expect(await exists("thumbnails", row.cover_source_path!)).toBe(true);
  expect(await exists("thumbnails", row.cover_path!)).toBe(true);
  expect((row.cover_crop as { height: number }).height).toBeLessThan(100); // the portrait was cut to 16:9
  expect(await exists("thumbnails", coverPath)).toBe(false);
  expect(row.file_path).toBe(filePath);
  expect(await exists("resources", filePath)).toBe(true);
  coverPath = row.cover_path!;
  coverSourcePath = row.cover_source_path!;
});

test("Adjust crop re-crops without choosing the file again", async () => {
  await openPage(page, `/admin/content/resources/${resourceId}`);
  const uploads = trackUploads(page);
  await page.getByRole("button", { name: "Adjust crop" }).click();
  const crop = page.getByRole("dialog", { name: "Crop image" });
  await crop.getByLabel("Zoom").fill("1.5");
  await crop.getByRole("button", { name: "Use this image" }).click();
  await expect(crop).toBeHidden();
  await page.getByRole("button", { name: "Save Changes" }).click();
  await expect(page.getByRole("heading", { name: "Content Library" })).toBeVisible();
  expect(uploads).toHaveLength(1);

  const row = await resourceRow();
  created.thumbnails.push(row.cover_path!);
  expect(row.cover_path).not.toBe(coverPath);
  expect(row.cover_source_path).toBe(coverSourcePath);
  expect(await exists("thumbnails", coverSourcePath)).toBe(true);
  expect(await exists("thumbnails", coverPath)).toBe(false);
  expect((row.cover_crop as { width: number }).width).toBeLessThan(100);
  coverPath = row.cover_path!;
});

test("dropping an image on the cover preview replaces it", async () => {
  await openPage(page, `/admin/content/resources/${resourceId}`);
  const uploads = trackUploads(page);
  const preview = page.getByRole("img", { name: "Cover Preview" });
  await expect(preview).toBeVisible();
  await dropFile(page, preview, { name: "wide.png", mimeType: "image/png", buffer: readFileSync(fixture("wide.png")) });
  const crop = page.getByRole("dialog", { name: "Crop image" });
  await expect(crop).toBeVisible();
  await crop.getByRole("button", { name: "Cancel" }).click();
  await expect(crop).toBeHidden();

  await dropFile(page, preview, { name: "guide.pdf", mimeType: "application/pdf", buffer: pdf("x") });
  await expect(page.getByText("This file type isn't supported")).toBeVisible();
  expect(uploads).toEqual([]);
});

test("cancelling the crop or undoing the change uploads nothing", async () => {
  await openPage(page, `/admin/content/resources/${resourceId}`);
  const uploads = trackUploads(page);
  const preview = page.getByRole("img", { name: "Cover Preview" });
  await expect(preview).toHaveAttribute("src", new RegExp(coverPath.split("/")[1]));

  await page.getByLabel("Cover Preview").setInputFiles(fixture("wide.png"));
  const crop = page.getByRole("dialog", { name: "Crop image" });
  await crop.getByRole("button", { name: "Cancel" }).click();
  await expect(crop).toBeHidden();
  await expect(preview).toHaveAttribute("src", new RegExp(coverPath.split("/")[1]));

  await page.getByLabel("Cover Preview").setInputFiles(fixture("wide.png"));
  await crop.getByRole("button", { name: "Use this image" }).click();
  await expect(preview).toHaveAttribute("src", /^blob:/);
  await page.getByRole("button", { name: "Undo change" }).click();
  await expect(preview).toHaveAttribute("src", new RegExp(coverPath.split("/")[1]));

  await page.getByRole("button", { name: "Save Changes" }).click();
  await expect(page.getByRole("heading", { name: "Content Library" })).toBeVisible();
  expect(uploads).toEqual([]);
  expect((await resourceRow()).cover_path).toBe(coverPath);
});

test("a failed save removes the images it uploaded", async () => {
  await openPage(page, `/admin/content/resources/${resourceId}`);
  const uploads = trackUploads(page);
  const failAction = (route: import("@playwright/test").Route) =>
    route.request().method() === "POST" && route.request().headers()["next-action"]
      ? route.fulfill({ status: 500, body: "boom" })
      : route.fallback();
  await page.route(`**/admin/content/resources/${resourceId}`, failAction);
  await page.getByLabel("Cover Preview").setInputFiles(fixture("portrait.png"));
  await page.getByRole("dialog", { name: "Crop image" }).getByRole("button", { name: "Use this image" }).click();
  await page.getByRole("button", { name: "Save Changes" }).click();
  await expect(page.getByText("Something went wrong. Please try again.")).toBeVisible();
  await expect(page.getByRole("img", { name: "Cover Preview" })).toHaveAttribute("src", /^blob:/);
  expect(uploads).toHaveLength(2);
  await expect.poll(async () => (await Promise.all(uploads.map((u) => exists("thumbnails", u)))).some(Boolean)).toBe(false);

  await page.unroute(`**/admin/content/resources/${resourceId}`, failAction);
  await page.getByRole("button", { name: "Save Changes" }).click();
  await expect(page.getByRole("heading", { name: "Content Library" })).toBeVisible();
  const row = await resourceRow();
  created.thumbnails.push(row.cover_path!, row.cover_source_path!);
  expect(row.cover_path).not.toBe(coverPath);
  coverPath = row.cover_path!;
  coverSourcePath = row.cover_source_path!;
});

test("an image over 20 MB is refused before any upload", async () => {
  await openPage(page, `/admin/content/resources/${resourceId}`);
  await page
    .getByLabel("Cover Preview")
    .setInputFiles({ name: "big.png", mimeType: "image/png", buffer: Buffer.alloc(21 * 1024 * 1024) });
  await expect(page.getByText("Image must be 20 MB or smaller")).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Crop image" })).toHaveCount(0);
});

test("unpublishing from the Resources tab hides the resource from learners; Save Changes keeps it hidden", async () => {
  await page.goto("/admin/content?tab=resources");
  const toggle = page.getByRole("switch", { name: `Publish ${NEW_TITLE}` });
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  expect((await resourceRow()).status).toBe("draft");

  const list = await openLearnerResources();
  await expect(list).toHaveCount(0);
  await expect(learnerPage.getByText(NEW_TITLE)).toHaveCount(0);

  // An unpublished resource offers Save & Publish; Save Changes leaves it unpublished.
  await openPage(page, `/admin/content/resources/${resourceId}`);
  await expect(page.getByRole("button", { name: "Save & Publish" }).first()).toBeVisible();
  await page.getByRole("button", { name: "Save Changes" }).first().click();
  await expect(page.getByRole("heading", { name: "Content Library" })).toBeVisible();
  expect((await resourceRow()).status).toBe("draft");
});

test("deleting asks first, then removes the row, the file and the cover", async () => {
  await openPage(page, `/admin/content/resources/${resourceId}`);
  await page.getByRole("button", { name: "Delete Resource" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete this resource?" });
  await expect(dialog).toContainText(NEW_TITLE);

  // Cancel changes nothing.
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  expect((await resourceRow()).id).toBe(resourceId);

  await page.getByRole("button", { name: "Delete Resource" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete resource" }).click();
  await expect(page).toHaveURL(/\/admin\/content\?tab=resources/);
  await expect(page.getByRole("row").filter({ hasText: NEW_TITLE })).toHaveCount(0);

  const { data } = await db().from("resources").select("id").eq("id", resourceId);
  expect(data).toEqual([]);
  expect(await exists("resources", filePath)).toBe(false);
  expect(await exists("thumbnails", coverPath)).toBe(false);
  expect(await exists("thumbnails", coverSourcePath)).toBe(false);

  // Gone for learners and for the edit page.
  await openLearnerResources();
  await expect(learnerPage.getByText(NEW_TITLE)).toHaveCount(0);
  await expectNotFound(page, `/admin/content/resources/${resourceId}`, [NEW_TITLE]);
});
