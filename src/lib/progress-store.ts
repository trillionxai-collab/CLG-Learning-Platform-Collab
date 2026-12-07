import "server-only";
import { canWatchLesson } from "@/lib/access";
import { advanceProgress, isLessonComplete } from "@/lib/progress";
import { createAdminClient } from "@/lib/supabase/admin";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type RecordProgressResult = {
  /** The lesson is complete (now or earlier). */
  completed: boolean;
  /** Set only on the report that completed the lesson and finished the course. */
  certificateCredentialId?: string;
};

/**
 * Applies one position report for a learner. This is the whole write path for
 * `lesson_progress` (learners have no direct write access), so every rule is
 * enforced here with the admin client and the server clock:
 *
 * - the lesson must be published, in a published course, and watchable
 *   (`canWatchLesson`: platform access or the free preview);
 * - `advanceProgress` decides how far `watched_until` may move, so skipping
 *   ahead does not count;
 * - `completed_at` is set once, when `isLessonComplete`, by a separate
 *   `update ... where completed_at is null` so it is never overwritten;
 * - once a lesson is complete, `issue_certificate` runs. It is idempotent and
 *   only issues when every published lesson of the course is complete, so
 *   calling it again also repairs a certificate that failed to issue earlier.
 *
 * `viewer` carries the already-verified user id and access flag (see
 * `getUserAccess`); `now` is a parameter so tests need not wait in real time.
 */
export async function recordProgressFor(
  viewer: { userId: string; hasAccess: boolean },
  input: { lessonId: string; positionSeconds: number },
  now = new Date(),
): Promise<RecordProgressResult> {
  const { lessonId, positionSeconds } = input;
  if (!UUID.test(lessonId) || !Number.isFinite(positionSeconds) || positionSeconds < 0) {
    throw new Error("Invalid progress report");
  }

  const db = createAdminClient();
  const { data: lesson, error: lessonError } = await db
    .from("lessons")
    .select("id, course_id, status, is_free_preview, duration_seconds, courses!inner(status)")
    .eq("id", lessonId)
    .maybeSingle();
  if (lessonError) throw new Error(`Could not load lesson: ${lessonError.message}`);
  if (!lesson || lesson.courses.status !== "published") throw new Error("Lesson not found");
  if (!canWatchLesson(viewer, lesson)) throw new Error("Not allowed");

  const position = Math.floor(
    lesson.duration_seconds > 0 ? Math.min(positionSeconds, lesson.duration_seconds) : positionSeconds,
  );

  const { data: row, error: rowError } = await db
    .from("lesson_progress")
    .select("watched_until, last_position, seconds_watched, completed_at, updated_at")
    .eq("user_id", viewer.userId)
    .eq("lesson_id", lessonId)
    .maybeSingle();
  if (rowError) throw new Error(`Could not load progress: ${rowError.message}`);

  const next = advanceProgress(
    {
      watchedUntil: row?.watched_until ?? 0,
      lastPosition: row?.last_position ?? 0,
      secondsWatched: row?.seconds_watched ?? 0,
      updatedAt: row ? new Date(row.updated_at) : null,
    },
    position,
    now,
  );

  const alreadyCompleted = row?.completed_at != null;
  const justCompleted = !alreadyCompleted && isLessonComplete(next.watchedUntil, lesson.duration_seconds);

  const { error: saveError } = await db.from("lesson_progress").upsert({
    user_id: viewer.userId,
    lesson_id: lessonId,
    watched_until: next.watchedUntil,
    last_position: next.lastPosition,
    seconds_watched: next.secondsWatched,
    updated_at: now.toISOString(),
  });
  if (saveError) throw new Error(`Could not save progress: ${saveError.message}`);

  // `completed_at` is not part of the upsert above: a report that read the row
  // before another one completed it must not write null over it. It is set
  // separately, and only while still null.
  if (justCompleted) {
    const { error: completeError } = await db
      .from("lesson_progress")
      .update({ completed_at: now.toISOString() })
      .eq("user_id", viewer.userId)
      .eq("lesson_id", lessonId)
      .is("completed_at", null);
    if (completeError) throw new Error(`Could not complete lesson: ${completeError.message}`);
  }

  if (!alreadyCompleted && !justCompleted) return { completed: false };

  const { data: credentialId, error: certError } = await db.rpc("issue_certificate", {
    user_id: viewer.userId,
    course_id: lesson.course_id,
  });
  if (certError) throw new Error(`Could not issue certificate: ${certError.message}`);

  return {
    completed: true,
    ...(justCompleted && credentialId ? { certificateCredentialId: credentialId } : {}),
  };
}
