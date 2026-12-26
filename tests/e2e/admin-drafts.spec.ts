import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { signIn } from "../helpers/auth";
import { adminClient } from "../helpers/db";
import { openPage } from "../helpers/open-page";

/**
 * Unsaved admin form changes are kept in the browser (IndexedDB) and come
 * back after a refresh. Self-contained: its own course and resource.
 */

const db = () => adminClient();
const RUN = randomUUID().slice(0, 8);
const COURSE = `Draft Course ${RUN}`;
const RESOURCE = `Draft Sheet ${RUN}`;
const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

test.describe.configure({ mode: "serial" });
test.setTimeout(90_000);

let context: BrowserContext;
let page: Page;
let courseId = "";
let otherCourseId = "";
let resourceId = "";
const thumbnails: string[] = [];

/** The stored draft whose key contains `match`, read straight from IndexedDB. */
async function storedDraft(target: Page, match: string) {
  return target.evaluate(async (match) => {
    const names = (await indexedDB.databases()).map((d) => d.name);
    if (!names.includes("cannalogic-drafts")) return null;
    const idb = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open("cannalogic-drafts");
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    try {
      if (!idb.objectStoreNames.contains("drafts")) return null;
      const store = idb.transaction("drafts").objectStore("drafts");
      const keys = await new Promise<IDBValidKey[]>((resolve) => {
        const r = store.getAllKeys();
        r.onsuccess = () => resolve(r.result);
      });
      const key = keys.find((k) => String(k).includes(match));
      if (!key) return null;
      const value = await new Promise<{ fields: Record<string, unknown>; image: unknown }>((resolve) => {
        const r = store.get(key);
        r.onsuccess = () => resolve(r.result);
      });
      return { fields: value.fields, hasImage: value.image !== null };
    } finally {
      idb.close();
    }
  }, match);
}

const coursePage = () => `/admin/content/courses/${courseId}`;
const editCourse = () => page.getByRole("button", { name: /Edit Course/ });
const courseDialog = () => page.getByRole("dialog", { name: "Edit Course" });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  const course = await db()
    .from("courses")
    .insert({ slug: COURSE.toLowerCase().replaceAll(" ", "-"), title: COURSE, topic: "Test Topic", status: "draft" })
    .select("id")
    .single();
  if (course.error) throw course.error;
  courseId = course.data.id;
  const other = await db()
    .from("courses")
    .insert({ slug: `other-${COURSE.toLowerCase().replaceAll(" ", "-")}`, title: `Other ${COURSE}`, topic: "Test Topic", status: "draft" })
    .select("id")
    .single();
  if (other.error) throw other.error;
  otherCourseId = other.data.id;
  const resource = await db()
    .from("resources")
    .insert({
      course_id: courseId,
      title: RESOURCE,
      type: "pdf",
      description: "Server text",
      file_path: `${courseId}/${randomUUID()}.pdf`,
      file_name: "sheet.pdf",
      size_bytes: 10,
      status: "draft",
    })
    .select("id")
    .single();
  if (resource.error) throw resource.error;
  resourceId = resource.data.id;

  context = await browser.newContext();
  page = await context.newPage();
  await signIn(page, "admin@test.local");
});

test.afterAll(async () => {
  await db().from("resources").delete().eq("course_id", courseId);
  await db().from("courses").delete().in("id", [courseId, otherCourseId]);
  if (thumbnails.length) await db().storage.from("thumbnails").remove(thumbnails);
  await context?.close();
});

test("course edits and a cropped image survive a refresh", async () => {
  await page.goto(coursePage());
  await editCourse().click();
  await courseDialog().getByLabel("Title").fill(`${COURSE} edited`);
  await courseDialog().getByLabel("Thumbnail").setInputFiles(fixture("wide.png"));
  await page.getByRole("dialog", { name: "Crop image" }).getByRole("button", { name: "Use this image" }).click();
  await expect(courseDialog().getByRole("img", { name: "Thumbnail" })).toBeVisible();
  await expect
    .poll(() => storedDraft(page, `course:${courseId}`))
    .toEqual({ fields: expect.objectContaining({ title: `${COURSE} edited` }), hasImage: true });

  await page.reload();
  await expect(editCourse()).toContainText("Unsaved changes");
  await editCourse().click();
  await expect(courseDialog().getByLabel("Title")).toHaveValue(`${COURSE} edited`);
  await expect(courseDialog().getByRole("img", { name: "Thumbnail" })).toBeVisible();
  await expect(courseDialog().getByRole("status")).toContainText("Unsaved changes from");

  await courseDialog().getByRole("button", { name: "Save Course" }).click();
  await expect(courseDialog()).toBeHidden();
  const { data } = await db().from("courses").select("title, thumbnail_path, thumbnail_source_path").eq("id", courseId).single();
  expect(data?.title).toBe(`${COURSE} edited`);
  expect(data?.thumbnail_path).toBeTruthy();
  thumbnails.push(data!.thumbnail_path!, data!.thumbnail_source_path!);

  await page.reload();
  await expect(page.getByRole("heading", { name: "Manage Course Videos" })).toBeVisible();
  await expect.poll(() => storedDraft(page, `course:${courseId}`)).toBeNull();
  await expect(editCourse()).not.toContainText("Unsaved changes");
});

test("Discard brings back the saved version", async () => {
  await page.goto(coursePage());
  await editCourse().click();
  await courseDialog().getByLabel("Title").fill("Not kept");
  await expect.poll(() => storedDraft(page, `course:${courseId}`)).not.toBeNull();
  await page.reload();
  await editCourse().click();
  await expect(courseDialog().getByLabel("Title")).toHaveValue("Not kept");
  await courseDialog().getByRole("button", { name: "Discard" }).click();
  await expect(courseDialog().getByLabel("Title")).toHaveValue(`${COURSE} edited`);
  await expect(courseDialog().getByRole("status")).toHaveCount(0);

  await page.reload();
  await expect.poll(() => storedDraft(page, `course:${courseId}`)).toBeNull();
  await expect(editCourse()).not.toContainText("Unsaved changes");
});

test("Cancel with changes asks first", async () => {
  await page.goto(coursePage());
  await editCourse().click();
  await courseDialog().getByLabel("Title").fill("Maybe");
  await courseDialog().getByRole("button", { name: "Cancel" }).click();
  await expect(courseDialog().getByText("Discard unsaved changes?")).toBeVisible();
  await courseDialog().getByRole("button", { name: "Keep editing" }).click();
  await expect(courseDialog()).toBeVisible();
  await expect(courseDialog().getByLabel("Title")).toHaveValue("Maybe");

  // Escape asks too.
  await page.keyboard.press("Escape");
  await expect(courseDialog().getByText("Discard unsaved changes?")).toBeVisible();
  await courseDialog().getByRole("button", { name: "Discard" }).click();
  await expect(courseDialog()).toBeHidden();

  await page.reload();
  await expect.poll(() => storedDraft(page, `course:${courseId}`)).toBeNull();
  await expect(editCourse()).not.toContainText("Unsaved changes");

  // With no changes, Cancel just closes.
  await editCourse().click();
  await courseDialog().getByRole("button", { name: "Cancel" }).click();
  await expect(courseDialog()).toBeHidden();
});

test("the resource form restores after a refresh", async () => {
  await openPage(page, `/admin/content/resources/${resourceId}`);
  await page.waitForLoadState("networkidle"); // typing before hydration can be lost
  await page.getByLabel("Description").fill("Draft text");
  await page.getByRole("radiogroup", { name: "Resource Type" }).getByRole("radio", { name: "Worksheet" }).click();
  await page.getByRole("switch", { name: "Allow Offline Download" }).click();
  await expect
    .poll(() => storedDraft(page, `resource:${resourceId}`))
    .toEqual({ fields: expect.objectContaining({ description: "Draft text", type: "worksheet", allowDownload: false }), hasImage: false });

  await page.reload();
  await expect(page.getByLabel("Description")).toHaveValue("Draft text");
  await expect(page.getByRole("radio", { name: "Worksheet" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("switch", { name: "Allow Offline Download" })).not.toBeChecked();
  await expect(page.getByRole("status")).toContainText("Unsaved changes from");
});

test("a draft older than the saved record says so", async () => {
  // The draft from the test above is still there.
  await new Promise((r) => setTimeout(r, 1100)); // updated_at must move past the draft's base
  const { error } = await db().from("resources").update({ title: `${RESOURCE} v2` }).eq("id", resourceId);
  if (error) throw error;
  await page.reload();
  await expect(page.getByRole("status")).toContainText("This was changed by someone else after your draft");
  await page.getByRole("button", { name: "Discard" }).click();
  await expect(page.getByLabel("Resource Title")).toHaveValue(`${RESOURCE} v2`);
  await expect(page.getByLabel("Description")).toHaveValue("Server text");
  await expect.poll(() => storedDraft(page, `resource:${resourceId}`)).toBeNull();
});

test("Escape twice keeps the course dialog usable", async () => {
  await page.goto(coursePage());
  await editCourse().click();
  await courseDialog().getByLabel("Title").fill("Escaping");
  await page.keyboard.press("Escape");
  await expect(courseDialog().getByText("Discard unsaved changes?")).toBeVisible();
  // Chrome closes the dialog on a second Escape without asking the page; do what it does.
  await page.evaluate(() => document.querySelector<HTMLDialogElement>("dialog[open]")!.close());
  await expect(courseDialog()).toBeVisible();
  await expect(courseDialog().getByText("Discard unsaved changes?")).toBeVisible();
  await courseDialog().getByRole("button", { name: "Discard" }).click();
  await expect(courseDialog()).toBeHidden();
  await editCourse().click();
  await expect(courseDialog()).toBeVisible();
  await courseDialog().getByRole("button", { name: "Cancel" }).click();
  await expect(courseDialog()).toBeHidden();
});

test("a new-resource draft stays with its course", async () => {
  await openPage(page, `/admin/content/resources/new?courseId=${courseId}`);
  await page.getByLabel("Resource Title").fill("For the first course");
  await expect.poll(() => storedDraft(page, `resource:new:${courseId}`)).not.toBeNull();

  await openPage(page, `/admin/content/resources/new?courseId=${otherCourseId}`);
  await expect(page.getByLabel("Assign to Topic / Course")).toHaveValue(otherCourseId);
  await expect(page.getByLabel("Resource Title")).toHaveValue("");
  await expect(page.getByRole("status")).toHaveCount(0);

  await openPage(page, `/admin/content/resources/new?courseId=${courseId}`);
  await expect(page.getByLabel("Resource Title")).toHaveValue("For the first course");
  await page.getByRole("button", { name: "Discard" }).click();
  await expect.poll(() => storedDraft(page, `resource:new:${courseId}`)).toBeNull();
});

test("a file dropped outside a drop zone is not opened", async () => {
  // The course page has a saved thumbnail, so no drop zone is on it.
  await page.goto(coursePage());
  await expect(page.getByRole("heading", { name: "Manage Course Videos" })).toBeVisible();
  // Polled: an event that arrives before React has hydrated the page is not covered yet.
  await expect
    .poll(() =>
      page.evaluate(() => {
        const transfer = new DataTransfer();
        transfer.items.add(new File(["x"], "photo.png", { type: "image/png" }));
        return ["dragover", "drop"].map((type) => {
          const event = new DragEvent(type, { dataTransfer: transfer, bubbles: true, cancelable: true });
          document.querySelector("main")!.dispatchEvent(event);
          return event.defaultPrevented;
        });
      }),
    )
    .toEqual([true, true]);
});
