/** What comes after a video, and where a lesson starts again. Pure, so the rules can be tested. */

export type EndLesson = { id: string; number: number; title: string; locked: boolean; done: boolean };

export type EndState =
  | { kind: "next"; lesson: EndLesson; countdown: boolean }
  /** The learner has to pay first: the unlock pop-up. */
  | { kind: "locked"; lesson: EndLesson }
  /** The last lesson ended, but some are unfinished. `first` is the earliest one. */
  | { kind: "left"; count: number; first: EndLesson }
  /** Everything is finished. No id means the certificate could not be found. */
  | { kind: "complete"; credentialId: string | null };

/** `lessons` in course order. `done` of the current one must already include its last save. */
export function endState(input: {
  lessons: EndLesson[];
  currentId: string;
  autoplay: boolean;
  credentialId: string | null;
}): EndState {
  const next = input.lessons[input.lessons.findIndex((l) => l.id === input.currentId) + 1];
  if (next) return next.locked ? { kind: "locked", lesson: next } : { kind: "next", lesson: next, countdown: input.autoplay };

  const left = input.lessons.filter((l) => !l.done);
  if (left.length === 0) return { kind: "complete", credentialId: input.credentialId };
  return left[0].locked ? { kind: "locked", lesson: left[0] } : { kind: "left", count: left.length, first: left[0] };
}

const END_SECONDS = 5;

/**
 * Where a lesson opens: where the learner stopped. One left at its end starts
 * over when it is finished, and otherwise at the first part not watched, so
 * that part can still be reached.
 */
export function resumePoint(
  seen: { lastPosition: number; watchedUntil: number; completed: boolean } | undefined,
  durationSeconds: number,
): number {
  if (!seen) return 0;
  const atEnd = durationSeconds > 0 && seen.lastPosition >= durationSeconds - END_SECONDS;
  if (!atEnd) return seen.lastPosition;
  return seen.completed ? 0 : seen.watchedUntil;
}
