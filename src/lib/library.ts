import "server-only";
import { entryLesson } from "@/lib/course-entry";
import { numberLessons } from "@/lib/lesson-number";
import { courseProgress, lessonPercent } from "@/lib/progress";
import { createServerClient } from "@/lib/supabase/server";

/**
 * Reads for My Courses, Saved, You and the certificate page. Run as the
 * signed-in user (RLS), always filtered to that user. Only published courses
 * and lessons are shown.
 */

export type MyCourse = {
  courseId: string;
  slug: string;
  title: string;
  thumbnailPath: string | null;
  /** All published lessons together. */
  durationSeconds: number;
  completed: number;
  total: number;
  percent: number;
  /** The lesson a tap opens (`entryLesson`): the next unfinished one, or the free preview without access. */
  next: {
    id: string;
    title: string;
    thumbnailPath: string | null;
    durationSeconds: number;
    /** How much of it was played; 100 when it is finished, so there is nothing to continue. */
    percent: number;
  };
  /** Credential id when the course is complete and a certificate exists. */
  credentialId: string | null;
};

/**
 * Courses with at least one progress row, most recently watched first.
 * A course is complete at 100% by `courseProgress`.
 */
export async function getMyCourses(viewer: { userId: string; hasAccess: boolean }): Promise<MyCourse[]> {
  const { userId } = viewer;
  const supabase = await createServerClient();
  const { data: rows, error } = await supabase
    .from("lesson_progress")
    .select(
      `lesson_id, watched_until, completed_at, updated_at,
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

  const watched = new Map(rows.map((row) => [row.lesson_id, row.watched_until]));
  const courseIds = [...byCourse.keys()];
  const [lessons, certificates] = await Promise.all([
    supabase
      .from("lessons")
      .select("id, course_id, title, thumbnail_path, duration_seconds, is_free_preview")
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
      const published = lessons.data
        .filter((l) => l.course_id === courseId)
        .map((l) => ({ ...l, isFreePreview: l.is_free_preview }));
      const doneSet = new Set(done);
      const next = entryLesson(published, doneSet, viewer.hasAccess);
      if (!next) return [];
      const summary = courseProgress(published.map((l) => l.id), done);
      return [
        {
          courseId,
          slug: course.slug,
          title: course.title,
          thumbnailPath: course.thumbnail_path,
          durationSeconds: published.reduce((sum, l) => sum + l.duration_seconds, 0),
          ...summary,
          next: {
            id: next.id,
            title: next.title,
            thumbnailPath: next.thumbnail_path ?? course.thumbnail_path,
            durationSeconds: next.duration_seconds,
            percent: lessonPercent(watched.get(next.id) ?? 0, next.duration_seconds, doneSet.has(next.id)) ?? 0,
          },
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
};

export type SavedItem = SavedCourse | SavedLesson;

/** The learner's saved courses and lessons, newest first. Unpublished ones are left out. */
export async function getSavedItems(userId: string): Promise<SavedItem[]> {
  const supabase = await createServerClient();
  const { data, error } = await supabase
    .from("saved_items")
    .select(
      `created_at,
       courses(id, slug, title, thumbnail_path, topic, status, lessons(status)),
       lessons(id, title, duration_seconds, thumbnail_path, status,
         courses(slug, title, thumbnail_path, status, lessons(id, position, status)))`,
    )
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Could not load saved items: ${error.message}`);

  return data.flatMap((row): SavedItem[] => {
    const course = row.courses;
    if (course) {
      if (course.status !== "published") return [];
      return [
        {
          kind: "course",
          id: course.id,
          slug: course.slug,
          title: course.title,
          thumbnailPath: course.thumbnail_path,
          topic: course.topic,
          lessonCount: course.lessons.filter((l) => l.status === "published").length,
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

/** Seconds really spent watching, all lessons together. */
export async function getSecondsWatched(userId: string): Promise<number> {
  const supabase = await createServerClient();
  const { data, error } = await supabase.from("lesson_progress").select("seconds_watched").eq("user_id", userId);
  if (error) throw new Error(`Could not load progress: ${error.message}`);
  return data.reduce((sum, p) => sum + p.seconds_watched, 0);
}

/** The learner's certificates, newest first. */
export async function getCertificates(userId: string): Promise<ProfileCertificate[]> {
  const supabase = await createServerClient();
  const { data, error } = await supabase
    .from("certificates")
    .select("credential_id, issued_at, course_title")
    .eq("user_id", userId)
    .order("issued_at", { ascending: false });
  if (error) throw new Error(`Could not load certificates: ${error.message}`);
  return data.map((c) => ({ credentialId: c.credential_id, courseTitle: c.course_title, issuedAt: c.issued_at }));
}

/** The learner's payments that went through, newest first. */
export async function getPurchases(userId: string): Promise<ProfilePurchase[]> {
  const supabase = await createServerClient();
  const { data, error } = await supabase
    .from("purchases")
    .select("id, paid_at, created_at, method, receipt_no, amount_paise")
    .eq("user_id", userId)
    .eq("status", "paid")
    .order("paid_at", { ascending: false });
  if (error) throw new Error(`Could not load purchases: ${error.message}`);
  return data.map((p) => ({
    id: p.id,
    date: p.paid_at ?? p.created_at,
    method: p.method,
    receiptNo: p.receipt_no,
    amountPaise: p.amount_paise,
  }));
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
