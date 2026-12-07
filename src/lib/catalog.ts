import "server-only";
import { createServerClient } from "@/lib/supabase/server";

/**
 * Reads for Discover and Course details. Run as the signed-in user (RLS), but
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
  position: number;
  title: string;
  durationSeconds: number;
  isFreePreview: boolean;
};

export type CourseDetails = CourseSummary & { lessons: LessonItem[] };

export type ContinueLearning = {
  courseSlug: string;
  courseTitle: string;
  thumbnailPath: string | null;
  lessonId: string;
  lessonTitle: string;
  /** 1-based position among the course's published lessons. */
  lessonNumber: number;
  lessonTotal: number;
  percent: number;
};

/** All published courses, in `sort_order`, with lesson count and total length. */
export async function listPublishedCourses(): Promise<CourseSummary[]> {
  const supabase = await createServerClient();
  const { data, error } = await supabase
    .from("courses")
    .select(
      "id, slug, title, description, topic, thumbnail_path, lessons(duration_seconds, status)",
    )
    .eq("status", "published")
    .eq("lessons.status", "published")
    .order("sort_order")
    .order("created_at");
  if (error) throw new Error(`Could not load courses: ${error.message}`);

  return data.map((course) => ({
    id: course.id,
    slug: course.slug,
    title: course.title,
    description: course.description,
    topic: course.topic,
    thumbnailPath: course.thumbnail_path,
    lessonCount: course.lessons.length,
    durationSeconds: course.lessons.reduce((sum, l) => sum + l.duration_seconds, 0),
  }));
}

/** A published course with its published lessons by `position`, or null. */
export async function getPublishedCourse(slug: string): Promise<CourseDetails | null> {
  const supabase = await createServerClient();
  const { data, error } = await supabase
    .from("courses")
    .select(
      `id, slug, title, description, topic, thumbnail_path,
       lessons(id, position, title, duration_seconds, is_free_preview, status)`,
    )
    .eq("slug", slug)
    .eq("status", "published")
    .eq("lessons.status", "published")
    .order("position", { referencedTable: "lessons" })
    .maybeSingle();
  if (error) throw new Error(`Could not load course: ${error.message}`);
  if (!data) return null;

  const lessons = data.lessons.map((l) => ({
    id: l.id,
    position: l.position,
    title: l.title,
    durationSeconds: l.duration_seconds,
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
 * The lesson the learner touched last and has not finished, or null when
 * there is no progress. Both the lesson and its course must be published.
 */
export async function getContinueLearning(userId: string): Promise<ContinueLearning | null> {
  const supabase = await createServerClient();
  const { data, error } = await supabase
    .from("lesson_progress")
    .select(
      `watched_until,
       lessons!inner(id, title, duration_seconds, course_id, status,
         courses!inner(slug, title, thumbnail_path, status))`,
    )
    .eq("user_id", userId)
    .is("completed_at", null)
    .eq("lessons.status", "published")
    .eq("lessons.courses.status", "published")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`Could not load progress: ${error.message}`);
  if (!data) return null;

  const lesson = data.lessons;
  const { data: siblings, error: siblingsError } = await supabase
    .from("lessons")
    .select("id")
    .eq("course_id", lesson.course_id)
    .eq("status", "published")
    .order("position");
  if (siblingsError) throw new Error(`Could not load lessons: ${siblingsError.message}`);

  const index = siblings.findIndex((s) => s.id === lesson.id);
  const percent =
    lesson.duration_seconds > 0
      ? Math.min(100, Math.round((data.watched_until / lesson.duration_seconds) * 100))
      : 0;
  return {
    courseSlug: lesson.courses.slug,
    courseTitle: lesson.courses.title,
    thumbnailPath: lesson.courses.thumbnail_path,
    lessonId: lesson.id,
    lessonTitle: lesson.title,
    lessonNumber: index + 1,
    lessonTotal: siblings.length,
    percent,
  };
}

/**
 * Where "Continue" should go for a course: the first published lesson the
 * learner has not completed, or the first lesson when all are done.
 */
export async function getResumeLessonId(
  userId: string,
  lessons: LessonItem[],
): Promise<string | null> {
  if (lessons.length === 0) return null;
  const supabase = await createServerClient();
  const { data, error } = await supabase
    .from("lesson_progress")
    .select("lesson_id, completed_at")
    .eq("user_id", userId)
    .in(
      "lesson_id",
      lessons.map((l) => l.id),
    );
  if (error) throw new Error(`Could not load progress: ${error.message}`);
  const done = new Set(data.filter((p) => p.completed_at).map((p) => p.lesson_id));
  return (lessons.find((l) => !done.has(l.id)) ?? lessons[0]).id;
}
