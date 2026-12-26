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

/** The report itself is wrong: bad input, no such lesson, or not this learner's to watch. */
export class ProgressRefused extends Error {}

const SAVE_ATTEMPTS = 3;

/**
 * Applies one position report for a learner. This is the whole write path for
 * `lesson_progress` (learners have no direct write access), so every rule is
 * enforced here with the admin client and the server clock:
 *
 * - the lesson must be published, in a published course, and watchable
 *   (`canWatchLesson`: platform access or the free preview);
 * - `advanceProgress` decides how far `watched_until` may move, so skipping
 *   ahead does not count;
 * - two reports at once (two tabs, or the leaving report and the 15-second
 *   one) never overwrite each other: a report is saved only if the row is
 *   still the one it read, and otherwise starts again from the new row;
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
    throw new ProgressRefused("Invalid progress report");
  }

  const db = createAdminClient();
  const { data: lesson, error: lessonError } = await db
    .from("lessons")
    .select("id, course_id, status, is_free_preview, duration_seconds, courses!inner(status)")
    .eq("id", lessonId)
    .maybeSingle();
  if (lessonError) throw new Error(`Could not load lesson: ${lessonError.message}`);
  if (!lesson || lesson.courses.status !== "published") throw new ProgressRefused("Lesson not found");
  if (!canWatchLesson(viewer, lesson)) throw new ProgressRefused("Not allowed");

  const position = Math.floor(
    lesson.duration_seconds > 0 ? Math.min(positionSeconds, lesson.duration_seconds) : positionSeconds,
  );

  let saved: { watchedUntil: number; alreadyCompleted: boolean } | null = null;
  for (let attempt = 0; attempt < SAVE_ATTEMPTS && !saved; attempt += 1) {
    saved = await saveReport(viewer.userId, lessonId, position, now);
  }
  if (!saved) throw new Error("Could not save progress: other reports kept arriving first");

  const { alreadyCompleted } = saved;
  const justCompleted = !alreadyCompleted && isLessonComplete(saved.watchedUntil, lesson.duration_seconds);

  // Set separately, and only while still null, so the first time is kept.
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

/**
 * Reads the learner's row, applies the report and writes it back, but only if
 * nobody else wrote in between. Null means someone did: read again.
 */
async function saveReport(
  userId: string,
  lessonId: string,
  position: number,
  now: Date,
): Promise<{ watchedUntil: number; alreadyCompleted: boolean } | null> {
  const progress = () => createAdminClient().from("lesson_progress");
  const { data: row, error: rowError } = await progress()
    .select("watched_until, last_position, seconds_watched, completed_at, updated_at")
    .eq("user_id", userId)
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
  // Never earlier than the stored time, or the same seconds could count twice.
  const updatedAt = row && new Date(row.updated_at) > now ? row.updated_at : now.toISOString();
  const values = {
    watched_until: next.watchedUntil,
    last_position: next.lastPosition,
    seconds_watched: next.secondsWatched,
    updated_at: updatedAt,
  };

  const { data: written, error: saveError } = row
    ? await progress()
        .update(values)
        .eq("user_id", userId)
        .eq("lesson_id", lessonId)
        .eq("updated_at", row.updated_at)
        .select("lesson_id")
    : await progress()
        .upsert({ user_id: userId, lesson_id: lessonId, ...values }, { ignoreDuplicates: true })
        .select("lesson_id");
  if (saveError) throw new Error(`Could not save progress: ${saveError.message}`);
  if (written.length === 0) return null;
  return { watchedUntil: next.watchedUntil, alreadyCompleted: row?.completed_at != null };
}
