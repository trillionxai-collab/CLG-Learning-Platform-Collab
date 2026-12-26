import { lessonPercent } from "@/lib/progress";

/**
 * Which lesson a tap on a course opens. With access: the first unfinished
 * one, or lesson 1 when none or all are finished. Without access: the free
 * preview, or lesson 1 (locked) when the admin marked none. Null for a course
 * with no lessons.
 */
export function entryLesson<L extends { id: string; isFreePreview: boolean }>(
  lessons: L[],
  doneIds: ReadonlySet<string>,
  hasAccess: boolean,
): L | null {
  const entry = hasAccess ? lessons.find((l) => !doneIds.has(l.id)) : lessons.find((l) => l.isFreePreview);
  return entry ?? lessons[0] ?? null;
}

type EntryLesson = { id: string; number: number; isFreePreview: boolean; durationSeconds: number };
export type LessonRecord = { lessonId: string; watchedUntil: number; completed: boolean; updatedAt: string };

export type CourseEntry = {
  /** The lesson a tap opens; null when the course has no lessons yet. */
  entry: { lessonId: string; number: number } | null;
  /** Set on one course only, the one being watched: how much of its entry lesson was played. */
  resume: { percent: number } | null;
};

/** Where a tap on a course goes: its lesson, or the course itself while it has none. */
export function courseHref(course: { slug: string; entry: CourseEntry["entry"] }): string {
  return course.entry ? `/courses/${course.slug}/lessons/${course.entry.lessonId}` : `/courses/${course.slug}`;
}

/**
 * Discover's courses, each with the lesson it opens. The course being watched
 * (the one touched last whose entry lesson is unfinished) comes first; the
 * rest keep the admin's order.
 */
export function discoverOrder<C extends { lessons: EntryLesson[] }>(
  courses: C[],
  progress: LessonRecord[],
  hasAccess: boolean,
): Array<C & CourseEntry> {
  const records = new Map(progress.map((p) => [p.lessonId, p]));
  const done = new Set(progress.filter((p) => p.completed).map((p) => p.lessonId));

  let watching = -1;
  let watchedLast = "";
  const entries = courses.map((course, index) => {
    const lesson = entryLesson(course.lessons, done, hasAccess);
    if (lesson && !done.has(lesson.id)) {
      const last = course.lessons.reduce((latest, l) => {
        const at = records.get(l.id)?.updatedAt ?? "";
        return at > latest ? at : latest;
      }, "");
      if (last > watchedLast) {
        watching = index;
        watchedLast = last;
      }
    }
    return lesson;
  });

  const all = courses.map((course, index) => {
    const lesson = entries[index];
    const watched = lesson ? (records.get(lesson.id)?.watchedUntil ?? 0) : 0;
    return {
      ...course,
      entry: lesson && { lessonId: lesson.id, number: lesson.number },
      resume:
        lesson && index === watching ? { percent: lessonPercent(watched, lesson.durationSeconds, false) ?? 0 } : null,
    };
  });
  return watching > 0 ? [all[watching], ...all.filter((_, index) => index !== watching)] : all;
}
