"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin-auth";
import { createVideo, deleteVideo, getVideo, signEmbedUrl, signTusUpload } from "@/lib/bunny";
import { isResourcePath, isThumbnailPath, nextFreeSlug, slugify } from "@/lib/content-utils";
import { listLessonResources, type LessonResource } from "@/lib/admin-content";
import { isCrop, staleThumbnailObjects, type Crop, type PickedImage } from "@/lib/image-crop";
import { razorpayKeys } from "@/lib/payments";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Admin content actions. Every one starts with `requireAdmin()` (the database
 * `is_admin()` check): a learner calling one directly gets an error and
 * nothing changes. None of them receives file bytes: the browser uploads
 * straight to Bunny and to Storage, then passes the resulting path or id here.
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

/**
 * A cropped image from the browser: the 16:9 output, the source it was cut
 * from and the crop. Every path must be a `{folder}/{uuid}.{ext}` object.
 */
const pickedImage = (message: string) =>
  z.object(
    {
      path: z.string().refine(isThumbnailPath, message),
      sourcePath: z.string().refine(isThumbnailPath, message).nullable(),
      crop: z.custom<Crop>(isCrop, message).nullable(),
    },
    message,
  );

/** The three columns of an image field, for an insert or update. */
const imageColumns = (prefix: "thumbnail" | "cover", image: PickedImage | undefined) =>
  image
    ? { [`${prefix}_path`]: image.path, [`${prefix}_source_path`]: image.sourcePath, [`${prefix}_crop`]: image.crop }
    : {};

/**
 * Deletes image objects that a saved row no longer uses. Failing only leaves
 * an orphan object, so it is logged and never thrown.
 */
async function removeThumbnails(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const { error } = await createAdminClient().storage.from("thumbnails").remove(paths);
  if (error) console.error(`Could not delete thumbnails ${paths.join(", ")}: ${error.message}`);
}

/** A row's stored image paths (before it is overwritten), or null when the row is gone. */
async function currentImage(
  table: "courses" | "lessons" | "resources",
  prefix: "thumbnail" | "cover",
  id: string,
): Promise<{ path: string | null; sourcePath: string | null } | null> {
  const { data, error } = await createAdminClient()
    .from(table)
    .select(`${prefix}_path, ${prefix}_source_path`)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Could not load ${table}: ${error.message}`);
  if (!data) return null;
  const row = data as unknown as Record<string, string | null>;
  return { path: row[`${prefix}_path`] ?? null, sourcePath: row[`${prefix}_source_path`] ?? null };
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
  /** Left out: an existing course keeps its status, a new one starts Unpublished. */
  status: status.optional(),
  thumbnail: pickedImage("Invalid thumbnail.").optional(),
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
  status?: "draft" | "published";
  thumbnail?: PickedImage;
}): Promise<Done<{ id: string }> | Failure> {
  await requireAdmin();
  const parsed = courseSchema.safeParse(input);
  if (!parsed.success) return firstIssue(parsed.error);
  const { id, title, description, topic, thumbnail } = parsed.data;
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
      ...(parsed.data.status ? { status: parsed.data.status } : {}),
      ...imageColumns("thumbnail", thumbnail),
      ...(slug ? { slug } : {}),
    };

    if (id) {
      const old = thumbnail ? await currentImage("courses", "thumbnail", id) : null;
      const { data, error } = await db.from("courses").update(fields).eq("id", id).select("id");
      if (error?.code === "23505") continue;
      if (error) throw new Error(`Could not save course: ${error.message}`);
      if (data.length === 0) return fail("Course not found.");
      if (old && thumbnail) await removeThumbnails(staleThumbnailObjects(old, thumbnail));
      refreshContent();
      return { ok: true, id };
    }
    const { data, error } = await db
      .from("courses")
      .insert({ status: "draft" as const, ...fields, slug: slug as string })
      .select("id")
      .single();
    if (error?.code === "23505") continue;
    if (error) throw new Error(`Could not create course: ${error.message}`);
    refreshContent();
    return { ok: true, id: data.id };
  }
  return fail("Could not find a free web address for this course. Try a different title.");
}

/**
 * Deletes an Unpublished course with everything in it. Certificates learners
 * earned stay valid: they keep their snapshot and lose only the course link
 * (`on delete set null`). Bunny videos go first and any failure stops the
 * delete, so no lesson is removed while its video is still on Bunny. Deleting
 * the row removes the lessons, resources, progress and saved items (cascade);
 * the Storage files go last, and a failure there is only logged (an orphan).
 */
export async function deleteCourse(id: string): Promise<Done | Failure> {
  await requireAdmin();
  if (!uuid.safeParse(id).success) return fail("Course not found.");
  const db = createAdminClient();

  const course = await db
    .from("courses")
    .select(
      `status, thumbnail_path, thumbnail_source_path,
       lessons(bunny_video_id, thumbnail_path, thumbnail_source_path),
       resources(file_path, cover_path, cover_source_path)`,
    )
    .eq("id", id)
    .maybeSingle();
  if (course.error) throw new Error(`Could not load course: ${course.error.message}`);
  if (!course.data) return fail("Course not found.");
  const c = course.data;
  if (c.status === "published") return fail("Unpublish the course before deleting it.");

  const results = await Promise.allSettled(c.lessons.map((l) => deleteVideo(l.bunny_video_id)));
  if (results.some((r) => r.status === "rejected")) {
    return fail("Could not delete every video from Bunny, so the course was kept. Try again.");
  }

  const { error } = await db.from("courses").delete().eq("id", id);
  if (error) throw new Error(`Could not delete course: ${error.message}`);

  const images = [
    c.thumbnail_path,
    c.thumbnail_source_path,
    ...c.lessons.flatMap((l) => [l.thumbnail_path, l.thumbnail_source_path]),
    ...c.resources.flatMap((r) => [r.cover_path, r.cover_source_path]),
  ];
  await removeThumbnails([...new Set(images.filter((p): p is string => !!p && isThumbnailPath(p)))]);
  const files = c.resources.map((r) => r.file_path).filter(isResourcePath);
  if (files.length > 0) {
    const removed = await db.storage.from("resources").remove(files);
    if (removed.error) console.error(`Could not delete resource files ${files.join(", ")}: ${removed.error.message}`);
  }
  refreshContent();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Lessons (videos)
// ---------------------------------------------------------------------------

/**
 * Step 1 of a video upload: creates the Bunny video and the draft lesson row
 * (last position + 1) and returns what the browser needs to upload straight
 * to Bunny with tus (signature valid for 24 hours).
 */
export async function createLessonUpload(input: {
  courseId: string;
  title: string;
}): Promise<Done<{ lessonId: string; videoId: string; tus: { endpoint: string; headers: Record<string, string> } }> | Failure> {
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

  const videoId = await createVideo(title);
  const { data, error } = await db
    .from("lessons")
    .insert({
      course_id: courseId,
      title,
      bunny_video_id: videoId,
      position: (last.data?.position ?? 0) + 1,
      status: "draft",
    })
    .select("id")
    .single();
  if (error) {
    await deleteVideo(videoId).catch(() => undefined); // do not leave an orphan video
    throw new Error(`Could not create lesson: ${error.message}`);
  }
  refreshContent();
  return { ok: true, lessonId: data.id, videoId, tus: signTusUpload(videoId) };
}

type LessonChanges = {
  title: string;
  description: string;
  /** Left out: the lesson keeps its status. */
  status?: "draft" | "published";
  isFreePreview: boolean;
  thumbnail?: PickedImage;
};

/**
 * The write behind `saveLesson` and the Publish switch. Becoming published
 * needs Bunny to have finished encoding (`encodeProgress === 100`), and
 * stores the duration from Bunny's `length`.
 */
async function applyLessonChanges(id: string, changes: LessonChanges): Promise<Done | Failure> {
  const db = createAdminClient();
  const current = await db
    .from("lessons")
    .select("status, bunny_video_id, is_free_preview, thumbnail_path, thumbnail_source_path")
    .eq("id", id)
    .maybeSingle();
  if (current.error) throw new Error(`Could not load lesson: ${current.error.message}`);
  if (!current.data) return fail("Lesson not found.");

  const nextStatus = changes.status ?? (current.data.status as "draft" | "published");
  let durationSeconds: number | undefined;
  if (nextStatus === "published" && current.data.status !== "published") {
    let video: Awaited<ReturnType<typeof getVideo>>;
    try {
      video = await getVideo(current.data.bunny_video_id);
    } catch {
      return fail("Could not check the video with Bunny. Try again.");
    }
    if (video.encodeProgress !== 100) return fail(STILL_PROCESSING);
    durationSeconds = Math.round(video.length);
  }

  if (changes.isFreePreview !== current.data.is_free_preview) {
    // One database function clears the course's other free previews and sets
    // this one in the same transaction. It runs before the row update: the
    // update must be the last step that can fail, because the browser deletes
    // a new thumbnail it uploaded when the save fails.
    const { error: previewError } = await db.rpc("set_lesson_free_preview", {
      p_lesson_id: id,
      p_enabled: changes.isFreePreview,
    });
    if (previewError) throw new Error(`Could not set free preview: ${previewError.message}`);
  }

  const { error } = await db
    .from("lessons")
    .update({
      title: changes.title,
      description: changes.description,
      status: nextStatus,
      ...imageColumns("thumbnail", changes.thumbnail),
      ...(durationSeconds === undefined ? {} : { duration_seconds: durationSeconds }),
    })
    .eq("id", id);
  if (error) throw new Error(`Could not save lesson: ${error.message}`);
  if (changes.thumbnail) {
    const old = { path: current.data.thumbnail_path, sourcePath: current.data.thumbnail_source_path };
    await removeThumbnails(staleThumbnailObjects(old, changes.thumbnail));
  }

  refreshContent();
  return { ok: true };
}

const lessonSchema = z.object({
  id: uuid,
  title: required(120),
  description: text(2000),
  status: status.optional(),
  isFreePreview: z.boolean(),
  thumbnail: pickedImage("Invalid thumbnail.").optional(),
  courseId: uuid.optional(),
});

/**
 * Saves a lesson's details. See `applyLessonChanges` for the publish and
 * free-preview rules. A different `courseId` first moves the video there
 * (`move_lesson`: last in the new course, with its attached resources, and no
 * longer a free preview). The move comes before the row update, which must
 * stay the last step that can fail (see `applyLessonChanges`).
 */
export async function saveLesson(input: {
  id: string;
  title: string;
  description: string;
  /** Left out: the lesson keeps its status. */
  status?: "draft" | "published";
  isFreePreview: boolean;
  thumbnail?: PickedImage;
  /** Left out: the lesson stays in its course. */
  courseId?: string;
}): Promise<Done | Failure> {
  await requireAdmin();
  const parsed = lessonSchema.safeParse(input);
  if (!parsed.success) return firstIssue(parsed.error);
  const { id, courseId, ...changes } = parsed.data;

  if (courseId) {
    const db = createAdminClient();
    const lesson = await db.from("lessons").select("course_id").eq("id", id).maybeSingle();
    if (lesson.error) throw new Error(`Could not load lesson: ${lesson.error.message}`);
    if (!lesson.data) return fail("Lesson not found.");
    if (lesson.data.course_id !== courseId) {
      const course = await db.from("courses").select("id").eq("id", courseId).maybeSingle();
      if (course.error) throw new Error(`Could not load course: ${course.error.message}`);
      if (!course.data) return fail("Course not found.");
      const { error } = await db.rpc("move_lesson", { p_lesson_id: id, p_course_id: courseId });
      if (error) throw new Error(`Could not move the video: ${error.message}`);
      changes.isFreePreview = false; // a moved video is never the new course's free preview
    }
  }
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

/** Deletes the Bunny video first, then the lesson row (so a failure never leaves a video nobody can find). */
export async function deleteLesson(id: string): Promise<Done | Failure> {
  await requireAdmin();
  if (!uuid.safeParse(id).success) return fail("Lesson not found.");
  const db = createAdminClient();

  const lesson = await db
    .from("lessons")
    .select("bunny_video_id, thumbnail_path, thumbnail_source_path")
    .eq("id", id)
    .maybeSingle();
  if (lesson.error) throw new Error(`Could not load lesson: ${lesson.error.message}`);
  if (!lesson.data) return fail("Lesson not found.");

  await deleteVideo(lesson.data.bunny_video_id);
  const { error } = await db.from("lessons").delete().eq("id", id);
  if (error) throw new Error(`Could not delete lesson: ${error.message}`);
  const images = [lesson.data.thumbnail_path, lesson.data.thumbnail_source_path];
  await removeThumbnails([...new Set(images.filter((p): p is string => !!p && isThumbnailPath(p)))]);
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
  /** Left out: an existing resource keeps its status, a new one starts Unpublished. */
  status: status.optional(),
  filePath: z.string().refine(isResourcePath, "Invalid file."),
  fileName: required(200),
  sizeBytes: z.number().int().positive(),
  cover: pickedImage("Invalid cover image.").optional(),
  allowDownload: z.boolean().optional(),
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
  status?: "draft" | "published";
  filePath: string;
  fileName: string;
  sizeBytes: number;
  cover?: PickedImage;
  /** Learners may save the file (default on for a new resource; left as is when omitted on an edit). */
  allowDownload?: boolean;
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
    ...(data.status ? { status: data.status } : {}),
    file_path: data.filePath,
    file_name: data.fileName,
    size_bytes: actualSize,
    ...imageColumns("cover", data.cover),
    ...(data.allowDownload === undefined ? {} : { allow_download: data.allowDownload }),
  };

  if (!data.id) {
    const { data: row, error } = await db
      .from("resources")
      .insert({ status: "draft" as const, ...fields })
      .select("id")
      .single();
    if (error) throw new Error(`Could not create resource: ${error.message}`);
    refreshContent();
    return { ok: true, id: row.id };
  }

  const existing = await db
    .from("resources")
    .select("file_path, cover_path, cover_source_path")
    .eq("id", data.id)
    .maybeSingle();
  if (existing.error) throw new Error(`Could not load resource: ${existing.error.message}`);
  if (!existing.data) return fail("Resource not found.");

  const { error } = await db.from("resources").update(fields).eq("id", data.id);
  if (error) throw new Error(`Could not save resource: ${error.message}`);

  const oldPath = existing.data.file_path;
  if (oldPath !== data.filePath) {
    // The old file is no longer referenced. Failing to delete it only leaves an orphan.
    await db.storage.from("resources").remove([oldPath]);
  }
  if (data.cover) {
    // Same for a replaced cover image and its source (thumbnails bucket).
    const old = { path: existing.data.cover_path, sourcePath: existing.data.cover_source_path ?? null };
    await removeThumbnails(staleThumbnailObjects(old, data.cover));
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

  const resource = await db
    .from("resources")
    .select("file_path, cover_path, cover_source_path")
    .eq("id", id)
    .maybeSingle();
  if (resource.error) throw new Error(`Could not load resource: ${resource.error.message}`);
  if (!resource.data) return fail("Resource not found.");

  const objects = [
    { bucket: "resources", path: resource.data.file_path },
    { bucket: "thumbnails", path: resource.data.cover_path },
    { bucket: "thumbnails", path: resource.data.cover_source_path },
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

/**
 * AD2d's free preview card. With a video, it becomes the course's one free
 * preview (the database function clears the others); with null, the current
 * preview is turned off.
 */
export async function setFreePreview(input: { courseId: string; lessonId: string | null }): Promise<Done | Failure> {
  await requireAdmin();
  const parsed = z.object({ courseId: uuid, lessonId: uuid.nullable() }).safeParse(input);
  if (!parsed.success) return fail("Could not change the free preview.");
  const { courseId, lessonId } = parsed.data;
  const db = createAdminClient();

  let target: { id: string; enabled: boolean } | null = null;
  if (lessonId) {
    const lesson = await db.from("lessons").select("course_id").eq("id", lessonId).maybeSingle();
    if (lesson.error) throw new Error(`Could not load lesson: ${lesson.error.message}`);
    if (lesson.data?.course_id !== courseId) return fail("That video is not in this course.");
    target = { id: lessonId, enabled: true };
  } else {
    const current = await db.from("lessons").select("id").eq("course_id", courseId).eq("is_free_preview", true);
    if (current.error) throw new Error(`Could not load the free preview: ${current.error.message}`);
    if (current.data[0]) target = { id: current.data[0].id, enabled: false };
  }

  if (target) {
    const { error } = await db.rpc("set_lesson_free_preview", { p_lesson_id: target.id, p_enabled: target.enabled });
    if (error) throw new Error(`Could not set free preview: ${error.message}`);
  }
  refreshContent();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// A lesson's video file (add a missing one, or replace it)
// ---------------------------------------------------------------------------

/** A Bunny video id (a GUID in practice). */
const bunnyVideoId = z.string().regex(/^[\w-]{1,64}$/);

/** Where Bunny is with a lesson's current video, for the editor. */
export async function lessonVideoInfo(
  lessonId: string,
): Promise<Done<{ encodeProgress: number; length: number }> | Failure> {
  await requireAdmin();
  if (!uuid.safeParse(lessonId).success) return fail("Lesson not found.");
  const lesson = await createAdminClient().from("lessons").select("bunny_video_id").eq("id", lessonId).maybeSingle();
  if (lesson.error) throw new Error(`Could not load lesson: ${lesson.error.message}`);
  if (!lesson.data) return fail("Lesson not found.");
  try {
    const video = await getVideo(lesson.data.bunny_video_id);
    return { ok: true, ...video };
  } catch {
    return fail("Could not check the video with Bunny.");
  }
}

/**
 * A signed player link (1 hour) for the admin preview. Works for drafts; the
 * preview records no progress, because only learner pages report it.
 */
export async function adminVideoUrl(lessonId: string): Promise<Done<{ url: string }> | Failure> {
  await requireAdmin();
  if (!uuid.safeParse(lessonId).success) return fail("Video not found.");
  const lesson = await createAdminClient().from("lessons").select("bunny_video_id").eq("id", lessonId).maybeSingle();
  if (lesson.error) throw new Error(`Could not load lesson: ${lesson.error.message}`);
  if (!lesson.data) return fail("Video not found.");
  return { ok: true, url: signEmbedUrl(lesson.data.bunny_video_id) };
}

/**
 * Starts uploading a new file for an existing lesson: a new Bunny video and a
 * signed tus upload. The lesson keeps its current video until
 * `finishVideoReplacement`, so learners never see a half-uploaded file.
 */
export async function startVideoReplacement(
  lessonId: string,
): Promise<Done<{ videoId: string; tus: { endpoint: string; headers: Record<string, string> } }> | Failure> {
  await requireAdmin();
  if (!uuid.safeParse(lessonId).success) return fail("Lesson not found.");
  const lesson = await createAdminClient().from("lessons").select("title").eq("id", lessonId).maybeSingle();
  if (lesson.error) throw new Error(`Could not load lesson: ${lesson.error.message}`);
  if (!lesson.data) return fail("Lesson not found.");
  const videoId = await createVideo(lesson.data.title);
  return { ok: true, videoId, tus: signTusUpload(videoId) };
}

/**
 * After the upload: the lesson points at the new video and the old one is
 * deleted from Bunny. The lesson becomes Unpublished, because the new file is
 * still processing; publishing it again checks Bunny and stores the length.
 */
export async function finishVideoReplacement(input: {
  lessonId: string;
  videoId: string;
}): Promise<Done<{ unpublished: boolean }> | Failure> {
  await requireAdmin();
  const parsed = z.object({ lessonId: uuid, videoId: bunnyVideoId }).safeParse(input);
  if (!parsed.success) return fail("Could not replace the video.");
  const { lessonId, videoId } = parsed.data;
  const db = createAdminClient();

  const lesson = await db.from("lessons").select("bunny_video_id, status").eq("id", lessonId).maybeSingle();
  if (lesson.error) throw new Error(`Could not load lesson: ${lesson.error.message}`);
  if (!lesson.data) return fail("Lesson not found.");
  try {
    await getVideo(videoId); // it must be a video of our library
  } catch {
    return fail("Could not find the uploaded video on Bunny. Try again.");
  }

  const { error } = await db
    .from("lessons")
    .update({ bunny_video_id: videoId, duration_seconds: 0, status: "draft" })
    .eq("id", lessonId);
  if (error) throw new Error(`Could not replace the video: ${error.message}`);
  const old = lesson.data.bunny_video_id;
  if (old !== videoId) {
    await deleteVideo(old).catch((e: unknown) => console.error(`Could not delete old Bunny video ${old}`, e));
  }
  refreshContent();
  return { ok: true, unpublished: lesson.data.status === "published" };
}

/** Deletes an upload that was abandoned (editor cancelled), unless a lesson uses it. */
export async function discardVideoUpload(videoId: string): Promise<Done | Failure> {
  await requireAdmin();
  if (!bunnyVideoId.safeParse(videoId).success) return fail("Could not discard the upload.");
  const used = await createAdminClient().from("lessons").select("id").eq("bunny_video_id", videoId).limit(1);
  if (used.error) throw new Error(`Could not check the video: ${used.error.message}`);
  if (used.data.length === 0) {
    await deleteVideo(videoId).catch((e: unknown) => console.error(`Could not delete Bunny video ${videoId}`, e));
  }
  return { ok: true };
}

/** AD2b's "Lesson Resources" list, refreshed after "+ Attach Resource" in another tab. */
export async function lessonResources(lessonId: string): Promise<LessonResource[]> {
  await requireAdmin();
  if (!uuid.safeParse(lessonId).success) return [];
  return listLessonResources(lessonId);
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

// ---------------------------------------------------------------------------
// Payments
// ---------------------------------------------------------------------------

const FEE_ERROR = "Enter a whole amount from ₹1 to ₹1,00,000.";

/**
 * The payment switch and the platform fee. A new fee applies to payments
 * started from now on. Turning payments off gives everyone access at once;
 * turning them on needs the Razorpay keys, or nobody could pay.
 */
export async function savePaymentSettings(input: { enabled: boolean; feeRupees: number }): Promise<Done | Failure> {
  await requireAdmin();
  const parsed = z
    .object({
      enabled: z.boolean("Could not change the payment setting."),
      feeRupees: z.number(FEE_ERROR).int(FEE_ERROR).min(1, FEE_ERROR).max(100_000, FEE_ERROR),
    })
    .safeParse(input);
  if (!parsed.success) return firstIssue(parsed.error);
  const { enabled, feeRupees } = parsed.data;
  if (enabled && razorpayKeys() === "missing") return fail("Add the Razorpay keys before turning payments on.");

  const { data, error } = await createAdminClient()
    .from("payment_settings")
    .update({ enabled, fee_paise: feeRupees * 100 })
    .eq("id", true)
    .select("id");
  if (error) throw new Error(`Could not save the payment settings: ${error.message}`);
  if (data.length === 0) throw new Error("Could not save the payment settings: the settings row is missing");
  // Every page can show a price or a lock.
  revalidatePath("/", "layout");
  return { ok: true };
}
