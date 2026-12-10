"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin-auth";
import { deleteVideo, getVideo, newLessonPublicId, signVideoUpload, type SignedUpload } from "@/lib/cloudinary";
import { isResourcePath, isThumbnailPath, nextFreeSlug, slugify } from "@/lib/content-utils";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Admin content actions. Every one starts with `requireAdmin()` (the database
 * `is_admin()` check): a learner calling one directly gets an error and
 * nothing changes. None of them receives file bytes: the browser uploads
 * straight to Cloudinary and to Storage, then passes the resulting path or id here.
 *
 * Expected problems come back as `{ ok: false, error }` (a thrown message
 * would be hidden in production builds); unexpected failures throw.
 */

type Failure = { ok: false; error: string };
type Done<T = object> = { ok: true } & T;
const fail = (error: string): Failure => ({ ok: false, error });

const MAX_RESOURCE_BYTES = 1024 * 1024 * 1024;
const STILL_PROCESSING = "Video is still processing";

const uuid = z.uuid();
const status = z.enum(["draft", "published"]);
const text = (max: number) => z.string().trim().max(max);
const required = (max: number, message = "Fill in every required field.") => text(max).min(1, message);

const refreshContent = () => revalidatePath("/admin/content", "layout");

function firstIssue(error: z.ZodError): Failure {
  return fail(error.issues[0]?.message || "Check the form and try again.");
}

// ---------------------------------------------------------------------------
// Courses
// ---------------------------------------------------------------------------

const courseSchema = z.object({
  id: uuid.optional(),
  title: required(120, "Enter a title."),
  slug: text(60).optional(),
  description: text(2000),
  topic: required(60),
  status,
  thumbnailPath: z.string().refine(isThumbnailPath, "Invalid thumbnail.").optional(),
});

/** Slugs already used by other courses that start with `base`. */
async function takenSlugs(base: string, exceptId?: string): Promise<string[]> {
  let query = createAdminClient().from("courses").select("slug").like("slug", `${base}%`);
  if (exceptId) query = query.neq("id", exceptId);
  const { data, error } = await query;
  if (error) throw new Error(`Could not check slugs: ${error.message}`);
  return data.map((row) => row.slug);
}

/**
 * Creates or updates a course. The slug comes from the title when none is
 * given and is made unique (`-2`, `-3`). An existing course keeps its slug
 * unless a new one is given: links to it keep working.
 */
export async function saveCourse(input: {
  id?: string;
  title: string;
  slug?: string;
  description: string;
  topic: string;
  status: "draft" | "published";
  thumbnailPath?: string;
}): Promise<Done<{ id: string }> | Failure> {
  await requireAdmin();
  const parsed = courseSchema.safeParse(input);
  if (!parsed.success) return firstIssue(parsed.error);
  const { id, title, description, topic, thumbnailPath } = parsed.data;
  const db = createAdminClient();

  const requested = parsed.data.slug ? slugify(parsed.data.slug) : null;
  const wantsSlug = requested ?? (id ? null : slugify(title));

  // The unique constraint is the last word: retry if another save took the slug between check and write.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const slug = wantsSlug ? nextFreeSlug(wantsSlug, await takenSlugs(wantsSlug, id)) : null;
    const fields = {
      title,
      description,
      topic,
      status: parsed.data.status,
      ...(thumbnailPath ? { thumbnail_path: thumbnailPath } : {}),
      ...(slug ? { slug } : {}),
    };

    if (id) {
      const { data, error } = await db.from("courses").update(fields).eq("id", id).select("id");
      if (error?.code === "23505") continue;
      if (error) throw new Error(`Could not save course: ${error.message}`);
      if (data.length === 0) return fail("Course not found.");
      refreshContent();
      return { ok: true, id };
    }
    const { data, error } = await db
      .from("courses")
      .insert({ ...fields, slug: slug as string })
      .select("id")
      .single();
    if (error?.code === "23505") continue;
    if (error) throw new Error(`Could not create course: ${error.message}`);
    refreshContent();
    return { ok: true, id: data.id };
  }
  return fail("Could not find a free web address for this course. Try a different title.");
}

// ---------------------------------------------------------------------------
// Lessons (videos)
// ---------------------------------------------------------------------------

/**
 * Step 1 of a video upload: creates the draft lesson row (last position + 1)
 * with a new Cloudinary public id, and returns the signed fields the browser
 * needs to upload straight to Cloudinary. Nothing exists on Cloudinary until
 * the upload finishes, so a failed insert leaves nothing behind.
 */
export async function createLessonUpload(input: {
  courseId: string;
  title: string;
}): Promise<Done<{ lessonId: string; upload: SignedUpload }> | Failure> {
  await requireAdmin();
  const parsed = z.object({ courseId: uuid, title: required(120) }).safeParse(input);
  if (!parsed.success) return fail("Enter a video title.");
  const { courseId, title } = parsed.data;
  const db = createAdminClient();

  const course = await db.from("courses").select("id").eq("id", courseId).maybeSingle();
  if (course.error) throw new Error(`Could not load course: ${course.error.message}`);
  if (!course.data) return fail("Course not found.");

  const last = await db
    .from("lessons")
    .select("position")
    .eq("course_id", courseId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (last.error) throw new Error(`Could not load lessons: ${last.error.message}`);

  const publicId = newLessonPublicId();
  const { data, error } = await db
    .from("lessons")
    .insert({
      course_id: courseId,
      title,
      video_public_id: publicId,
      position: (last.data?.position ?? 0) + 1,
      status: "draft",
    })
    .select("id")
    .single();
  if (error) throw new Error(`Could not create lesson: ${error.message}`);
  refreshContent();
  return { ok: true, lessonId: data.id, upload: signVideoUpload(publicId) };
}

/**
 * Fresh upload signature for a lesson whose upload stopped (Cloudinary only
 * accepts a signature for an hour). The browser resumes from where it was.
 */
export async function resignLessonUpload(lessonId: string): Promise<Done<{ upload: SignedUpload }> | Failure> {
  await requireAdmin();
  if (!uuid.safeParse(lessonId).success) return fail("Lesson not found.");
  const lesson = await createAdminClient().from("lessons").select("video_public_id").eq("id", lessonId).maybeSingle();
  if (lesson.error) throw new Error(`Could not load lesson: ${lesson.error.message}`);
  if (!lesson.data) return fail("Lesson not found.");
  return { ok: true, upload: signVideoUpload(lesson.data.video_public_id) };
}

type LessonChanges = {
  title: string;
  description: string;
  status: "draft" | "published";
  isFreePreview: boolean;
  thumbnailPath?: string;
};

/**
 * The write behind `saveLesson` and the Publish switch. Becoming published
 * needs the upload to be on Cloudinary with its 720p version ready, and
 * stores the duration Cloudinary reports.
 */
async function applyLessonChanges(id: string, changes: LessonChanges): Promise<Done | Failure> {
  const db = createAdminClient();
  const current = await db
    .from("lessons")
    .select("status, video_public_id, is_free_preview")
    .eq("id", id)
    .maybeSingle();
  if (current.error) throw new Error(`Could not load lesson: ${current.error.message}`);
  if (!current.data) return fail("Lesson not found.");

  let durationSeconds: number | undefined;
  if (changes.status === "published" && current.data.status !== "published") {
    let video: Awaited<ReturnType<typeof getVideo>>;
    try {
      video = await getVideo(current.data.video_public_id);
    } catch {
      return fail("Could not check the video with Cloudinary. Try again.");
    }
    // null: the upload never finished, so there is nothing to play yet.
    if (!video?.ready) return fail(STILL_PROCESSING);
    durationSeconds = video.durationSeconds;
  }

  const { error } = await db
    .from("lessons")
    .update({
      title: changes.title,
      description: changes.description,
      status: changes.status,
      ...(changes.thumbnailPath ? { thumbnail_path: changes.thumbnailPath } : {}),
      ...(durationSeconds === undefined ? {} : { duration_seconds: durationSeconds }),
    })
    .eq("id", id);
  if (error) throw new Error(`Could not save lesson: ${error.message}`);

  if (changes.isFreePreview !== current.data.is_free_preview) {
    // One database function clears the course's other free previews and sets
    // this one in the same transaction.
    const { error: previewError } = await db.rpc("set_lesson_free_preview", {
      p_lesson_id: id,
      p_enabled: changes.isFreePreview,
    });
    if (previewError) throw new Error(`Could not set free preview: ${previewError.message}`);
  }
  refreshContent();
  return { ok: true };
}

const lessonSchema = z.object({
  id: uuid,
  title: required(120),
  description: text(2000),
  status,
  isFreePreview: z.boolean(),
  thumbnailPath: z.string().refine(isThumbnailPath, "Invalid thumbnail.").optional(),
});

/** Saves a lesson's details. See `applyLessonChanges` for the publish and free-preview rules. */
export async function saveLesson(input: {
  id: string;
  title: string;
  description: string;
  status: "draft" | "published";
  isFreePreview: boolean;
  thumbnailPath?: string;
}): Promise<Done | Failure> {
  await requireAdmin();
  const parsed = lessonSchema.safeParse(input);
  if (!parsed.success) return firstIssue(parsed.error);
  const { id, ...changes } = parsed.data;
  return applyLessonChanges(id, changes);
}

/** Saves the new order of a course's lessons (every lesson of the course, once). */
export async function reorderLessons(input: { courseId: string; orderedIds: string[] }): Promise<Done | Failure> {
  await requireAdmin();
  const parsed = z.object({ courseId: uuid, orderedIds: z.array(uuid) }).safeParse(input);
  if (!parsed.success) return fail("Could not read the new order.");
  const { error } = await createAdminClient().rpc("reorder_lessons", {
    p_course_id: parsed.data.courseId,
    p_ordered_ids: parsed.data.orderedIds,
  });
  if (error) {
    if (error.code === "P0001") return fail("The lesson list changed. Reload the page and try again.");
    throw new Error(`Could not reorder lessons: ${error.message}`);
  }
  refreshContent();
  return { ok: true };
}

/** Deletes the Cloudinary video first, then the lesson row (so a failure never leaves a video nobody can find). */
export async function deleteLesson(id: string): Promise<Done | Failure> {
  await requireAdmin();
  if (!uuid.safeParse(id).success) return fail("Lesson not found.");
  const db = createAdminClient();

  const lesson = await db.from("lessons").select("video_public_id").eq("id", id).maybeSingle();
  if (lesson.error) throw new Error(`Could not load lesson: ${lesson.error.message}`);
  if (!lesson.data) return fail("Lesson not found.");

  await deleteVideo(lesson.data.video_public_id);
  const { error } = await db.from("lessons").delete().eq("id", id);
  if (error) throw new Error(`Could not delete lesson: ${error.message}`);
  refreshContent();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Resources
// ---------------------------------------------------------------------------

const resourceSchema = z.object({
  id: uuid.optional(),
  title: required(120),
  type: z.enum(["pdf", "poster", "worksheet", "audio"]),
  description: text(2000),
  courseId: uuid,
  lessonId: uuid.nullish(),
  status,
  filePath: z.string().refine(isResourcePath, "Invalid file."),
  fileName: required(200),
  sizeBytes: z.number().int().positive(),
  coverPath: z.string().refine(isThumbnailPath, "Invalid cover image.").optional(),
});

/** The size of an object in the `resources` bucket, or null when it is not there. */
async function resourceObjectSize(path: string): Promise<number | null> {
  const slash = path.lastIndexOf("/");
  const { data, error } = await createAdminClient()
    .storage.from("resources")
    .list(path.slice(0, slash), { search: path.slice(slash + 1), limit: 10 });
  if (error) throw new Error(`Could not check the file: ${error.message}`);
  const object = data.find((o) => o.name === path.slice(slash + 1));
  if (!object) return null;
  const size = object.metadata?.size;
  return typeof size === "number" ? size : 0;
}

/**
 * Creates or updates a resource after the browser has uploaded its file to
 * the `resources` bucket. The object must exist and be at most 1 GB (the size
 * stored is the real one). Replacing the file deletes the old object, in the
 * `resources` bucket only.
 */
export async function saveResource(input: {
  id?: string;
  title: string;
  type: "pdf" | "poster" | "worksheet" | "audio";
  description: string;
  courseId: string;
  lessonId?: string | null;
  status: "draft" | "published";
  filePath: string;
  fileName: string;
  sizeBytes: number;
  coverPath?: string;
}): Promise<Done<{ id: string }> | Failure> {
  await requireAdmin();
  const parsed = resourceSchema.safeParse(input);
  if (!parsed.success) return firstIssue(parsed.error);
  const data = parsed.data;
  if (data.sizeBytes > MAX_RESOURCE_BYTES) return fail("File must be 1 GB or smaller");

  const db = createAdminClient();
  const actualSize = await resourceObjectSize(data.filePath);
  if (actualSize === null) return fail("The file was not uploaded. Choose it again.");
  if (actualSize <= 0 || actualSize > MAX_RESOURCE_BYTES) return fail("File must be 1 GB or smaller");

  const lessonId = data.lessonId ?? null;
  if (lessonId) {
    const lesson = await db.from("lessons").select("course_id").eq("id", lessonId).maybeSingle();
    if (lesson.error) throw new Error(`Could not load lesson: ${lesson.error.message}`);
    if (lesson.data?.course_id !== data.courseId) return fail("That lesson is not in the chosen course.");
  }

  const fields = {
    title: data.title,
    type: data.type,
    description: data.description,
    course_id: data.courseId,
    lesson_id: lessonId,
    status: data.status,
    file_path: data.filePath,
    file_name: data.fileName,
    size_bytes: actualSize,
    ...(data.coverPath ? { cover_path: data.coverPath } : {}),
  };

  if (!data.id) {
    const { data: row, error } = await db.from("resources").insert(fields).select("id").single();
    if (error) throw new Error(`Could not create resource: ${error.message}`);
    refreshContent();
    return { ok: true, id: row.id };
  }

  const existing = await db.from("resources").select("file_path, cover_path").eq("id", data.id).maybeSingle();
  if (existing.error) throw new Error(`Could not load resource: ${existing.error.message}`);
  if (!existing.data) return fail("Resource not found.");

  const { error } = await db.from("resources").update(fields).eq("id", data.id);
  if (error) throw new Error(`Could not save resource: ${error.message}`);

  const oldPath = existing.data.file_path;
  if (oldPath !== data.filePath) {
    // The old file is no longer referenced. Failing to delete it only leaves an orphan.
    await db.storage.from("resources").remove([oldPath]);
  }
  const oldCover = existing.data.cover_path;
  if (data.coverPath && oldCover && oldCover !== data.coverPath && isThumbnailPath(oldCover)) {
    // Same for a replaced cover image (thumbnails bucket).
    await db.storage.from("thumbnails").remove([oldCover]);
  }
  refreshContent();
  return { ok: true, id: data.id };
}

/**
 * Deletes a resource: its file (`resources` bucket) and cover (`thumbnails`
 * bucket) first, then the row. A storage error is logged and does not stop the
 * delete (it only leaves an orphan object); paths that are not in the
 * `{folder}/{uuid}.{ext}` shape are never passed to Storage.
 */
export async function deleteResource(id: string): Promise<Done | Failure> {
  await requireAdmin();
  if (!uuid.safeParse(id).success) return fail("Resource not found.");
  const db = createAdminClient();

  const resource = await db.from("resources").select("file_path, cover_path").eq("id", id).maybeSingle();
  if (resource.error) throw new Error(`Could not load resource: ${resource.error.message}`);
  if (!resource.data) return fail("Resource not found.");

  const objects = [
    { bucket: "resources", path: resource.data.file_path },
    { bucket: "thumbnails", path: resource.data.cover_path },
  ] as const;
  for (const { bucket, path } of objects) {
    if (!path || !isResourcePath(path)) continue;
    const { error } = await db.storage.from(bucket).remove([path]);
    if (error) console.error(`Could not delete ${bucket}/${path}: ${error.message}`);
  }

  const { error } = await db.from("resources").delete().eq("id", id);
  if (error) throw new Error(`Could not delete resource: ${error.message}`);
  refreshContent();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Publish switch in the library
// ---------------------------------------------------------------------------

/** The Publish switch on a library row (video, course or resource). Videos follow the same gate as `saveLesson`. */
export async function setPublished(input: {
  kind: "lesson" | "course" | "resource";
  id: string;
  status: "draft" | "published";
}): Promise<Done | Failure> {
  await requireAdmin();
  const parsed = z.object({ kind: z.enum(["lesson", "course", "resource"]), id: uuid, status }).safeParse(input);
  if (!parsed.success) return fail("Could not change the status.");
  const { kind, id } = parsed.data;
  const db = createAdminClient();

  if (kind === "lesson") {
    const lesson = await db.from("lessons").select("title, description, is_free_preview").eq("id", id).maybeSingle();
    if (lesson.error) throw new Error(`Could not load lesson: ${lesson.error.message}`);
    if (!lesson.data) return fail("Lesson not found.");
    return applyLessonChanges(id, {
      title: lesson.data.title,
      description: lesson.data.description,
      status: parsed.data.status,
      isFreePreview: lesson.data.is_free_preview,
    });
  }

  const table = kind === "course" ? "courses" : "resources";
  const { data, error } = await db.from(table).update({ status: parsed.data.status }).eq("id", id).select("id");
  if (error) throw new Error(`Could not change status: ${error.message}`);
  if (data.length === 0) return fail("Not found.");
  refreshContent();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

/**
 * Clears a learner's mobile number ("Clear mobile number" on AD3c). Phones are
 * unverified in Phase 1, so a wrong or squatted number would otherwise block
 * its real owner from signing up (the sign-up check reads `profiles.phone`).
 * The learner keeps the account and signs in with their email.
 */
export async function clearUserPhone(userId: string): Promise<Done | Failure> {
  await requireAdmin();
  const parsed = uuid.safeParse(userId);
  if (!parsed.success) return fail("User not found.");

  const { data, error } = await createAdminClient()
    .from("profiles")
    .update({ phone: null })
    .eq("id", parsed.data)
    .select("id");
  if (error) throw new Error(`Could not clear the mobile number: ${error.message}`);
  if (data.length === 0) return fail("User not found.");
  revalidatePath("/admin/users", "layout");
  return { ok: true };
}
