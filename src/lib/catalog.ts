import "server-only";
import { discoverOrder, type CourseEntry } from "@/lib/course-entry";
import { numberLessons } from "@/lib/lesson-number";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerClient } from "@/lib/supabase/server";

/**
 * Reads for Discover and the lesson page. Run as the signed-in user (RLS), but
 * every query also filters `status = 'published'` itself: admins can read
 * drafts, and they should see the learner view here.
 */

export type CourseSummary = {
  id: string;
  slug: string;
  title: string;
  description: string;
  topic: string;
  thumbnailPath: string | null;
  lessonCount: number;
  durationSeconds: number;
};

export type LessonItem = {
  id: string;
  /** 1-based place among the published lessons (see `numberLessons`), not the stored position. */
  number: number;
  title: string;
  description: string;
  durationSeconds: number;
  thumbnailPath: string | null;
  isFreePreview: boolean;
};

export type CourseDetails = CourseSummary & { lessons: LessonItem[] };

export type DiscoverCourse = CourseSummary & CourseEntry & { saved: boolean };

/**
 * All published courses for Discover, each with the lesson a tap opens and
 * whether the learner saved it. The course being watched comes first, the
 * rest in `sort_order`.
 */
export async function getDiscoverCourses(viewer: { userId: string; hasAccess: boolean }): Promise<DiscoverCourse[]> {
  const supabase = await createServerClient();
  const [courses, progress, saved] = await Promise.all([
    supabase
      .from("courses")
      .select(
        `id, slug, title, description, topic, thumbnail_path,
         lessons(id, position, duration_seconds, is_free_preview, status)`,
      )
      .eq("status", "published")
      .eq("lessons.status", "published")
      .order("sort_order")
      .order("created_at"),
    supabase
      .from("lesson_progress")
      .select("lesson_id, watched_until, completed_at, updated_at")
      .eq("user_id", viewer.userId),
    supabase.from("saved_items").select("course_id").eq("user_id", viewer.userId).not("course_id", "is", null),
  ]);
  if (courses.error) throw new Error(`Could not load courses: ${courses.error.message}`);
  if (progress.error) throw new Error(`Could not load progress: ${progress.error.message}`);
  if (saved.error) throw new Error(`Could not load saved items: ${saved.error.message}`);

  const savedIds = new Set(saved.data.map((s) => s.course_id));
  return discoverOrder(
    courses.data.map((course) => ({
      id: course.id,
      slug: course.slug,
      title: course.title,
      description: course.description,
      topic: course.topic,
      thumbnailPath: course.thumbnail_path,
      lessonCount: course.lessons.length,
      durationSeconds: course.lessons.reduce((sum, l) => sum + l.duration_seconds, 0),
      saved: savedIds.has(course.id),
      lessons: numberLessons(course.lessons).map((l) => ({
        id: l.id,
        number: l.number,
        isFreePreview: l.is_free_preview,
        durationSeconds: l.duration_seconds,
      })),
    })),
    progress.data.map((p) => ({
      lessonId: p.lesson_id,
      watchedUntil: p.watched_until,
      completed: p.completed_at !== null,
      updatedAt: p.updated_at,
    })),
    viewer.hasAccess,
  );
}

/** A published course with its published lessons by `position` (numbered 1, 2, 3...), or null. */
export async function getPublishedCourse(slug: string): Promise<CourseDetails | null> {
  const supabase = await createServerClient();
  const { data, error } = await supabase
    .from("courses")
    .select(
      `id, slug, title, description, topic, thumbnail_path,
       lessons(id, position, title, description, duration_seconds, thumbnail_path, is_free_preview, status)`,
    )
    .eq("slug", slug)
    .eq("status", "published")
    .eq("lessons.status", "published")
    .order("position", { referencedTable: "lessons" })
    .maybeSingle();
  if (error) throw new Error(`Could not load course: ${error.message}`);
  if (!data) return null;

  const lessons = numberLessons(data.lessons).map((l) => ({
    id: l.id,
    number: l.number,
    title: l.title,
    description: l.description,
    durationSeconds: l.duration_seconds,
    thumbnailPath: l.thumbnail_path,
    isFreePreview: l.is_free_preview,
  }));
  return {
    id: data.id,
    slug: data.slug,
    title: data.title,
    description: data.description,
    topic: data.topic,
    thumbnailPath: data.thumbnail_path,
    lessonCount: lessons.length,
    durationSeconds: lessons.reduce((sum, l) => sum + l.durationSeconds, 0),
    lessons,
  };
}

/**
 * The Bunny video id of a lesson. Only for lessons the viewer may watch: the
 * page signs it on the server and must never pass the raw id to the client.
 * Read with the admin client, because learners have no business reading ids:
 * the caller must have checked `canWatchLesson` first.
 */
export async function getLessonVideoId(lessonId: string): Promise<string> {
  const { data, error } = await createAdminClient()
    .from("lessons")
    .select("bunny_video_id")
    .eq("id", lessonId)
    .single();
  if (error) throw new Error(`Could not load video: ${error.message}`);
  return data.bunny_video_id;
}

export type LessonProgressItem = {
  lessonId: string;
  watchedUntil: number;
  lastPosition: number;
  completed: boolean;
};

/** The learner's own progress rows for these lessons. */
export async function getLessonProgress(
  userId: string,
  lessonIds: string[],
): Promise<LessonProgressItem[]> {
  if (lessonIds.length === 0) return [];
  const supabase = await createServerClient();
  const { data, error } = await supabase
    .from("lesson_progress")
    .select("lesson_id, watched_until, last_position, completed_at")
    .eq("user_id", userId)
    .in("lesson_id", lessonIds);
  if (error) throw new Error(`Could not load progress: ${error.message}`);
  return data.map((p) => ({
    lessonId: p.lesson_id,
    watchedUntil: p.watched_until,
    lastPosition: p.last_position,
    completed: p.completed_at !== null,
  }));
}

export type ResourceItem = { id: string; title: string; type: string; sizeBytes: number; allowDownload: boolean };

/** Published resources of a course. The file path stays on the server. */
export async function getCourseResources(courseId: string): Promise<ResourceItem[]> {
  const supabase = await createServerClient();
  const { data, error } = await supabase
    .from("resources")
    .select("id, title, type, size_bytes, allow_download")
    .eq("course_id", courseId)
    .eq("status", "published")
    .order("created_at");
  if (error) throw new Error(`Could not load resources: ${error.message}`);
  return data.map((r) => ({
    id: r.id,
    title: r.title,
    type: r.type,
    sizeBytes: r.size_bytes,
    allowDownload: r.allow_download,
  }));
}
