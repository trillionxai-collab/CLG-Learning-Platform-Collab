/**
 * Lesson progress rules. Pure, so they can be tested without a database.
 * The server action applies them with the server clock; the client only
 * reports where the player is.
 */

export type ProgressState = {
  /** Furthest second reached by playing. Skips do not count. */
  watchedUntil: number;
  /** Where the player was at the last report (the resume point). */
  lastPosition: number;
  /** Real play time in seconds. */
  secondsWatched: number;
};

const MAX_ELAPSED_SECONDS = 30;

/**
 * Applies one position report.
 *
 * `elapsed` is the server time since the previous report, clamped to 0-30 s
 * (0 with no previous row). A player can honestly move at most about real
 * time, so the position may advance by `allowance = 2 * elapsed + 3`; a bigger
 * jump is a skip and does not move `watchedUntil`.
 */
export function advanceProgress(
  prev: ProgressState & { updatedAt: Date | null },
  positionSeconds: number,
  now: Date,
): ProgressState {
  const elapsed = prev.updatedAt
    ? Math.min(MAX_ELAPSED_SECONDS, Math.max(0, (now.getTime() - prev.updatedAt.getTime()) / 1000))
    : 0;
  const allowance = 2 * elapsed + 3;

  let { watchedUntil, secondsWatched } = prev;
  if (positionSeconds > watchedUntil && positionSeconds <= watchedUntil + allowance) {
    watchedUntil = positionSeconds;
  }
  const moved = positionSeconds - prev.lastPosition;
  if (moved > 0 && moved <= allowance) {
    // secondsWatched is an integer column; rounding error stays under 1 s per report.
    secondsWatched += Math.round(elapsed);
  }
  return { watchedUntil, lastPosition: positionSeconds, secondsWatched };
}

/** Watched to within 3 seconds of the end. Unknown duration never completes. */
export function isLessonComplete(watchedUntil: number, durationSeconds: number): boolean {
  return durationSeconds > 0 && watchedUntil >= durationSeconds - 3;
}

/** Counts only lessons that are still published; percent is rounded down. */
export function courseProgress(
  publishedLessonIds: string[],
  completedLessonIds: string[],
): { completed: number; total: number; percent: number } {
  const published = new Set(publishedLessonIds);
  const completed = new Set(completedLessonIds.filter((id) => published.has(id))).size;
  const total = published.size;
  return { completed, total, percent: total === 0 ? 0 : Math.floor((completed / total) * 100) };
}
