import "server-only";
import { numberLessons } from "@/lib/lesson-number";
import { courseProgress } from "@/lib/progress";
import { createServerClient } from "@/lib/supabase/server";

/**
 * Reads for My Courses, Saved, Profile and the certificate page. Run as the
 * signed-in user (RLS), always filtered to that user. Only published courses
 * and lessons are shown.
 */

export type MyCourse = {
  courseId: string;
  slug: string;
  title: string;
  thumbnailPath: string | null;
  completed: number;
  total: number;
  percent: number;
  /** The first published lesson not yet completed (or the first lesson when all are done). */
  nextLessonId: string;
  nextLessonNumber: number;
  /** Credential id when the course is complete and a certificate exists. */
  credentialId: string | null;
};

/**
 * Courses with at least one progress row, most recently watched first.
 * A course is complete at 100% by `courseProgress`.
 */
export async function getMyCourses(userId: string): Promise<MyCourse[]> {
  const supabase = await createServerClient();
  const { data: rows, error } = await supabase
    .from("lesson_progress")
    .select(
      `lesson_id, completed_at, updated_at,
       lessons!inner(course_id, status, courses!inner(id, slug, title, thumbnail_path, status))`,
    )
    .eq("user_id", userId)
    .eq("lessons.status", "published")
    .eq("lessons.courses.status", "published");
  if (error) throw new Error(`Could not load progress: ${error.message}`);
  if (rows.length === 0) return [];

  const byCourse = new Map<string, { course: (typeof rows)[number]["lessons"]["courses"]; done: string[]; last: string }>();
  for (const row of rows) {
    const course = row.lessons.courses;
    const entry = byCourse.get(course.id) ?? { course, done: [], last: "" };
    if (row.completed_at) entry.done.push(row.lesson_id);
    if (row.updated_at > entry.last) entry.last = row.updated_at;
    byCourse.set(course.id, entry);
  }

  const courseIds = [...byCourse.keys()];
  const [lessons, certificates] = await Promise.all([
    supabase
      .from("lessons")
      .select("id, course_id")
      .in("course_id", courseIds)
      .eq("status", "published")
      .order("position"),
    supabase.from("certificates").select("course_id, credential_id").eq("user_id", userId).in("course_id", courseIds),
  ]);
  if (lessons.error) throw new Error(`Could not load lessons: ${lessons.error.message}`);
  if (certificates.error) throw new Error(`Could not load certificates: ${certificates.error.message}`);

  return [...byCourse.entries()]
    .sort(([, a], [, b]) => b.last.localeCompare(a.last))
    .flatMap(([courseId, { course, done }]) => {
      const ids = lessons.data.filter((l) => l.course_id === courseId).map((l) => l.id);
      if (ids.length === 0) return [];
      const summary = courseProgress(ids, done);
      const doneSet = new Set(done);
      const nextIndex = Math.max(0, ids.findIndex((id) => !doneSet.has(id)));
      return [
        {
          courseId,
          slug: course.slug,
          title: course.title,
          thumbnailPath: course.thumbnail_path,
          ...summary,
          nextLessonId: ids[nextIndex],
          nextLessonNumber: nextIndex + 1,
          credentialId:
            summary.percent === 100
              ? (certificates.data.find((c) => c.course_id === courseId)?.credential_id ?? null)
              : null,
        },
      ];
    });
}

export type SavedCourse = {
  kind: "course";
  id: string;
  slug: string;
  title: string;
  thumbnailPath: string | null;
  topic: string;
  lessonCount: number;
  durationSeconds: number;
};

export type SavedLesson = {
  kind: "lesson";
  id: string;
  courseSlug: string;
  title: string;
  /** "Lesson 3 of Course title" parts: the lesson's number among the course's published lessons. */
  number: number;
  courseTitle: string;
  thumbnailPath: string | null;
  durationSeconds: number;
  isFreePreview: boolean;
};

export type SavedItem = SavedCourse | SavedLesson;

/** The learner's saved courses and lessons, newest first. Unpublished ones are left out. */
export async function getSavedItems(userId: string): Promise<SavedItem[]> {
  const supabase = await createServerClient();
  const { data, error } = await supabase
    .from("saved_items")
    .select(
      `created_at,
       courses(id, slug, title, thumbnail_path, topic, status, lessons(duration_seconds, status)),
       lessons(id, title, duration_seconds, thumbnail_path, is_free_preview, status,
         courses(slug, title, thumbnail_path, status, lessons(id, position, status)))`,
    )
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Could not load saved items: ${error.message}`);

  return data.flatMap((row): SavedItem[] => {
    const course = row.courses;
    if (course) {
      if (course.status !== "published") return [];
      const lessons = course.lessons.filter((l) => l.status === "published");
      return [
        {
          kind: "course",
          id: course.id,
          slug: course.slug,
          title: course.title,
          thumbnailPath: course.thumbnail_path,
          topic: course.topic,
          lessonCount: lessons.length,
          durationSeconds: lessons.reduce((sum, l) => sum + l.duration_seconds, 0),
        },
      ];
    }
    const lesson = row.lessons;
    if (lesson && lesson.status === "published" && lesson.courses.status === "published") {
      const published = lesson.courses.lessons.filter((l) => l.status === "published");
      const number = numberLessons(published).find((l) => l.id === lesson.id)?.number ?? 1;
      return [
        {
          kind: "lesson",
          id: lesson.id,
          courseSlug: lesson.courses.slug,
          title: lesson.title,
          number,
          courseTitle: lesson.courses.title,
          thumbnailPath: lesson.thumbnail_path ?? lesson.courses.thumbnail_path,
          durationSeconds: lesson.duration_seconds,
          isFreePreview: lesson.is_free_preview,
        },
      ];
    }
    return [];
  });
}

/** Whether the learner has saved this course or lesson. */
export async function isSaved(
  userId: string,
  target: { courseId: string } | { lessonId: string },
): Promise<boolean> {
  const supabase = await createServerClient();
  const query = supabase.from("saved_items").select("id").eq("user_id", userId);
  const { data, error } = await ("courseId" in target
    ? query.eq("course_id", target.courseId)
    : query.eq("lesson_id", target.lessonId)
  ).maybeSingle();
  if (error) throw new Error(`Could not check saved: ${error.message}`);
  return data !== null;
}

export type ProfileCertificate = { credentialId: string; courseTitle: string; issuedAt: string };
export type ProfilePurchase = {
  id: string;
  date: string;
  method: string | null;
  receiptNo: string | null;
  amountPaise: number;
};
export type ProfileData = {
  secondsWatched: number;
  certificates: ProfileCertificate[];
  purchases: ProfilePurchase[];
};

/** Everything the Profile page shows besides the viewer: watch time, certificates, paid purchases. */
export async function getProfileData(userId: string): Promise<ProfileData> {
  const supabase = await createServerClient();
  const [progress, certificates, purchases] = await Promise.all([
    supabase.from("lesson_progress").select("seconds_watched").eq("user_id", userId),
    supabase
      .from("certificates")
      .select("credential_id, issued_at, course_title")
      .eq("user_id", userId)
      .order("issued_at", { ascending: false }),
    supabase
      .from("purchases")
      .select("id, paid_at, created_at, method, receipt_no, amount_paise")
      .eq("user_id", userId)
      .eq("status", "paid")
      .order("paid_at", { ascending: false }),
  ]);
  if (progress.error) throw new Error(`Could not load progress: ${progress.error.message}`);
  if (certificates.error) throw new Error(`Could not load certificates: ${certificates.error.message}`);
  if (purchases.error) throw new Error(`Could not load purchases: ${purchases.error.message}`);

  return {
    secondsWatched: progress.data.reduce((sum, p) => sum + p.seconds_watched, 0),
    certificates: certificates.data.map((c) => ({
      credentialId: c.credential_id,
      courseTitle: c.course_title,
      issuedAt: c.issued_at,
    })),
    purchases: purchases.data.map((p) => ({
      id: p.id,
      date: p.paid_at ?? p.created_at,
      method: p.method,
      receiptNo: p.receipt_no,
      amountPaise: p.amount_paise,
    })),
  };
}

/** The number of the learner's certificate for a course, or null when there is none yet. */
export async function getCourseCertificateId(userId: string, courseId: string): Promise<string | null> {
  const supabase = await createServerClient();
  const { data, error } = await supabase
    .from("certificates")
    .select("credential_id")
    .eq("user_id", userId)
    .eq("course_id", courseId)
    .maybeSingle();
  if (error) throw new Error(`Could not load certificate: ${error.message}`);
  return data?.credential_id ?? null;
}

export type CertificateDetails = {
  credentialId: string;
  name: string;
  issuedAt: string;
  courseTitle: string;
  lessonCount: number;
  durationSeconds: number;
};

/**
 * One of the learner's own certificates, or null (also for someone else's).
 * Title, lesson count and duration are the snapshot taken when it was issued.
 */
export async function getOwnCertificate(
  userId: string,
  credentialId: string,
): Promise<CertificateDetails | null> {
  const supabase = await createServerClient();
  const { data, error } = await supabase
    .from("certificates")
    .select("credential_id, name_on_certificate, issued_at, course_title, lesson_count, duration_seconds")
    .eq("user_id", userId)
    .eq("credential_id", credentialId)
    .maybeSingle();
  if (error) throw new Error(`Could not load certificate: ${error.message}`);
  if (!data) return null;

  return {
    credentialId: data.credential_id,
    name: data.name_on_certificate,
    issuedAt: data.issued_at,
    courseTitle: data.course_title,
    lessonCount: data.lesson_count,
    durationSeconds: data.duration_seconds,
  };
}
