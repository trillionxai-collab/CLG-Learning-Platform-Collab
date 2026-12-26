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
 * How much faster than real time a position may move and still count as
 * watching. The fastest speed that counts is 2x; the rest makes up for reports
 * that arrive late and for play time being rounded down.
 */
const MAX_RATE = 2.5;
const SLACK_SECONDS = 3;

/**
 * Applies one position report.
 *
 * `elapsed` is the server time since the previous report, clamped to 0-30 s
 * (0 with no previous row). The position may advance by
 * `allowance = MAX_RATE * elapsed + 3`; a bigger jump is a skip and does not
 * move `watchedUntil`.
 *
 * The +3 slack is granted per report, so on its own a script reporting every
 * half second could creep ahead at several times real time. A cumulative cap
 * closes that: `watchedUntil` may never exceed `MAX_RATE * secondsWatched + 3`, using
 * the play time after this report. `secondsWatched` only grows by whole
 * seconds of real elapsed time (rounded down, so tiny gaps add nothing), which
 * ties total progress to total time spent. `watchedUntil` never goes down.
 */
export function advanceProgress(
  prev: ProgressState & { updatedAt: Date | null },
  positionSeconds: number,
  now: Date,
): ProgressState {
  const elapsed = prev.updatedAt
    ? Math.min(MAX_ELAPSED_SECONDS, Math.max(0, (now.getTime() - prev.updatedAt.getTime()) / 1000))
    : 0;
  const allowance = MAX_RATE * elapsed + SLACK_SECONDS;

  let secondsWatched = prev.secondsWatched;
  const moved = positionSeconds - prev.lastPosition;
  if (moved > 0 && moved <= allowance) {
    // secondsWatched is an integer column; rounding down never over-counts.
    secondsWatched += Math.floor(elapsed);
  }

  let watchedUntil = prev.watchedUntil;
  if (
    positionSeconds > watchedUntil &&
    positionSeconds <= watchedUntil + allowance &&
    positionSeconds <= MAX_RATE * secondsWatched + SLACK_SECONDS
  ) {
    watchedUntil = positionSeconds;
  }
  return { watchedUntil, lastPosition: positionSeconds, secondsWatched };
}

/** Watched to within 3 seconds of the end. Unknown duration never completes. */
export function isLessonComplete(watchedUntil: number, durationSeconds: number): boolean {
  return durationSeconds > 0 && watchedUntil >= durationSeconds - 3;
}

/**
 * How much of a lesson was played, for the admin: rounded down, and never 100
 * before the lesson counts as finished. Null while the length is unknown.
 */
export function lessonPercent(watchedUntil: number, durationSeconds: number, completed: boolean): number | null {
  if (completed) return 100;
  if (durationSeconds <= 0) return null;
  return Math.min(99, Math.floor((watchedUntil / durationSeconds) * 100));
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
