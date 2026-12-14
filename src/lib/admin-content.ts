import "server-only";
import { requireAdmin } from "@/lib/admin-auth";
import { getVideoState } from "@/lib/bunny";
import type { VideoState } from "@/lib/content-utils";
import { toPickedImage, type PickedImage } from "@/lib/image-crop";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Reads for the admin content pages (AD2, AD2b, AD2c, AD2d). They use the
 * service role, so each one calls `requireAdmin()` first. Views and enrolled
 * counts come from `admin_content_stats()`.
 */

export type Status = "draft" | "published";

export type VideoRow = {
  id: string;
  courseId: string;
  courseTitle: string;
  topic: string;
  title: string;
  durationSeconds: number;
  /** Bunny's state, only for a video with no stored length yet. */
  video: VideoState | null;
  status: Status;
  views: number;
  updatedAt: string;
  /** The resources attached to this video, by title. */
  resources: LessonResource[];
};

export type CourseRow = {
  id: string;
  slug: string;
  title: string;
  description: string;
  topic: string;
  thumbnailPath: string | null;
  status: Status;
  lessonCount: number;
  enrolled: number;
  freePreview: { title: string; durationSeconds: number } | null;
};

export type ResourceRow = {
  id: string;
  title: string;
  type: string;
  status: Status;
  fileName: string;
  sizeBytes: number;
  courseTitle: string | null;
};

export type ContentLibrary = { videos: VideoRow[]; courses: CourseRow[]; resources: ResourceRow[] };

/** Bunny's state for each lesson with no stored length yet, asked in parallel. */
async function videoStates(
  rows: { id: string; bunny_video_id: string; duration_seconds: number }[],
): Promise<Map<string, VideoState>> {
  const pending = rows.filter((r) => r.duration_seconds === 0);
  const states = await Promise.all(pending.map((r) => getVideoState(r.bunny_video_id)));
  return new Map(pending.map((r, i) => [r.id, states[i]]));
}

async function loadStats(): Promise<{ views: Map<string, number>; enrolled: Map<string, number> }> {
  const { data, error } = await createAdminClient().rpc("admin_content_stats");
  if (error) throw new Error(`Could not load content stats: ${error.message}`);
  const views = new Map<string, number>();
  const enrolled = new Map<string, number>();
  for (const row of data) (row.kind === "lesson" ? views : enrolled).set(row.id, row.total);
  return { views, enrolled };
}

/** Everything the library shows, newest first. */
export async function getContentLibrary(): Promise<ContentLibrary> {
  await requireAdmin();
  const db = createAdminClient();
  const [lessons, courses, resources, stats] = await Promise.all([
    db
      .from("lessons")
      .select("id, course_id, title, bunny_video_id, duration_seconds, status, updated_at, courses(title, topic)")
      .order("updated_at", { ascending: false }),
    db
      .from("courses")
      .select("id, slug, title, description, topic, thumbnail_path, status, lessons(title, duration_seconds, is_free_preview)")
      .order("created_at", { ascending: false }),
    db
      .from("resources")
      .select("id, lesson_id, title, type, status, file_name, size_bytes, courses(title)")
      .order("created_at", { ascending: false }),
    loadStats(),
  ]);
  if (lessons.error) throw new Error(`Could not load videos: ${lessons.error.message}`);
  if (courses.error) throw new Error(`Could not load courses: ${courses.error.message}`);
  if (resources.error) throw new Error(`Could not load resources: ${resources.error.message}`);
  const states = await videoStates(lessons.data);

  const byLesson = new Map<string, LessonResource[]>();
  for (const r of resources.data) {
    if (r.lesson_id) byLesson.set(r.lesson_id, [...(byLesson.get(r.lesson_id) ?? []), { id: r.id, title: r.title, type: r.type }]);
  }

  return {
    videos: lessons.data.map((l) => ({
      id: l.id,
      courseId: l.course_id,
      courseTitle: l.courses?.title ?? "",
      topic: l.courses?.topic ?? "",
      title: l.title,
      durationSeconds: l.duration_seconds,
      video: states.get(l.id) ?? null,
      status: l.status as Status,
      views: stats.views.get(l.id) ?? 0,
      updatedAt: l.updated_at,
      resources: (byLesson.get(l.id) ?? []).sort((a, b) => a.title.localeCompare(b.title)),
    })),
    courses: courses.data.map((c) => {
      const preview = c.lessons.find((l) => l.is_free_preview);
      return {
        id: c.id,
        slug: c.slug,
        title: c.title,
        description: c.description,
        topic: c.topic,
        thumbnailPath: c.thumbnail_path,
        status: c.status as Status,
        lessonCount: c.lessons.length,
        enrolled: stats.enrolled.get(c.id) ?? 0,
        freePreview: preview ? { title: preview.title, durationSeconds: preview.duration_seconds } : null,
      };
    }),
    resources: resources.data.map((r) => ({
      id: r.id,
      title: r.title,
      type: r.type,
      status: r.status as Status,
      fileName: r.file_name,
      sizeBytes: r.size_bytes,
      courseTitle: r.courses?.title ?? null,
    })),
  };
}

export type CourseOption = { id: string; title: string; lessons: { id: string; title: string }[] };

/** Courses (with their lessons) for the upload forms' pickers. */
export async function getCourseOptions(): Promise<CourseOption[]> {
  await requireAdmin();
  const { data, error } = await createAdminClient()
    .from("courses")
    .select("id, title, lessons(id, title, position)")
    .order("title")
    .order("position", { referencedTable: "lessons" });
  if (error) throw new Error(`Could not load courses: ${error.message}`);
  return data.map((c) => ({
    id: c.id,
    title: c.title,
    lessons: c.lessons.map((l) => ({ id: l.id, title: l.title })),
  }));
}

export type AdminResource = {
  updatedAt: string;
  id: string;
  title: string;
  type: "pdf" | "poster" | "worksheet" | "audio";
  description: string;
  courseId: string;
  lessonId: string | null;
  status: Status;
  filePath: string;
  fileName: string;
  sizeBytes: number;
  cover: PickedImage | null;
  allowDownload: boolean;
};

/** One resource for the edit form, or null when the id is unknown. */
export async function getAdminResource(id: string): Promise<AdminResource | null> {
  await requireAdmin();
  const { data, error } = await createAdminClient()
    .from("resources")
    .select(
      "id, title, type, description, course_id, lesson_id, status, file_path, file_name, size_bytes, cover_path, cover_source_path, cover_crop, allow_download, updated_at",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Could not load resource: ${error.message}`);
  if (!data) return null;
  return {
    id: data.id,
    title: data.title,
    type: data.type as AdminResource["type"],
    description: data.description,
    courseId: data.course_id ?? "", // "" for an old standalone resource: the form makes you pick a course
    lessonId: data.lesson_id,
    status: data.status as Status,
    filePath: data.file_path,
    fileName: data.file_name,
    sizeBytes: data.size_bytes,
    cover: toPickedImage(data.cover_path, data.cover_source_path, data.cover_crop),
    allowDownload: data.allow_download,
    updatedAt: data.updated_at,
  };
}

export type LessonResource = { id: string; title: string; type: string };

/** The resources attached to one video, by title (AD2b "Lesson Resources"). */
export async function listLessonResources(lessonId: string): Promise<LessonResource[]> {
  await requireAdmin();
  const { data, error } = await createAdminClient()
    .from("resources")
    .select("id, title, type")
    .eq("lesson_id", lessonId)
    .order("title");
  if (error) throw new Error(`Could not load lesson resources: ${error.message}`);
  return data;
}

export type AdminLesson = {
  updatedAt: string;
  id: string;
  position: number;
  title: string;
  description: string;
  status: Status;
  durationSeconds: number;
  /** Bunny's state, only for a video with no stored length yet. */
  video: VideoState | null;
  thumbnail: PickedImage | null;
  isFreePreview: boolean;
  views: number;
  /** The resources attached to this video, by title. */
  resources: LessonResource[];
};

/** A resource on the course page (AD2d), with the video it is attached to. */
export type CourseResource = ResourceRow & { lessonId: string | null; lessonTitle: string | null };

export type AdminCourse = CourseRow & {
  updatedAt: string;
  thumbnail: PickedImage | null;
  lessons: AdminLesson[];
  resources: CourseResource[];
};

/** One course with all its lessons (drafts too) by position, or null. */
export async function getAdminCourse(id: string): Promise<AdminCourse | null> {
  await requireAdmin();
  const db = createAdminClient();
  const [course, stats] = await Promise.all([
    db
      .from("courses")
      .select(
        `id, slug, title, description, topic, thumbnail_path, thumbnail_source_path, thumbnail_crop, status, updated_at,
         lessons(id, position, updated_at, title, description, status, bunny_video_id, duration_seconds, thumbnail_path, thumbnail_source_path,
           thumbnail_crop, is_free_preview, resources(id, title, type)),
         resources(id, title, type, status, file_name, size_bytes, lesson_id, lessons(title, position))`,
      )
      .eq("id", id)
      .order("position", { referencedTable: "lessons" })
      .maybeSingle(),
    loadStats(),
  ]);
  if (course.error) throw new Error(`Could not load course: ${course.error.message}`);
  if (!course.data) return null;
  const c = course.data;
  const states = await videoStates(c.lessons);

  const lessons: AdminLesson[] = c.lessons.map((l) => ({
    id: l.id,
    updatedAt: l.updated_at,
    position: l.position,
    title: l.title,
    description: l.description,
    status: l.status as Status,
    durationSeconds: l.duration_seconds,
    video: states.get(l.id) ?? null,
    thumbnail: toPickedImage(l.thumbnail_path, l.thumbnail_source_path, l.thumbnail_crop),
    isFreePreview: l.is_free_preview,
    views: stats.views.get(l.id) ?? 0,
    resources: [...l.resources].sort((a, b) => a.title.localeCompare(b.title)),
  }));
  const preview = lessons.find((l) => l.isFreePreview);
  // Whole-course resources first, then by video position, then by title.
  const resources: CourseResource[] = [...c.resources]
    .sort(
      (a, b) =>
        (a.lessons?.position ?? -1) - (b.lessons?.position ?? -1) || a.title.localeCompare(b.title),
    )
    .map((r) => ({
      id: r.id,
      title: r.title,
      type: r.type,
      status: r.status as Status,
      fileName: r.file_name,
      sizeBytes: r.size_bytes,
      courseTitle: c.title,
      lessonId: r.lesson_id,
      lessonTitle: r.lessons?.title ?? null,
    }));
  return {
    id: c.id,
    slug: c.slug,
    title: c.title,
    description: c.description,
    topic: c.topic,
    thumbnailPath: c.thumbnail_path,
    thumbnail: toPickedImage(c.thumbnail_path, c.thumbnail_source_path, c.thumbnail_crop),
    updatedAt: c.updated_at,
    status: c.status as Status,
    lessonCount: lessons.length,
    enrolled: stats.enrolled.get(c.id) ?? 0,
    freePreview: preview ? { title: preview.title, durationSeconds: preview.durationSeconds } : null,
    lessons,
    resources,
  };
}
