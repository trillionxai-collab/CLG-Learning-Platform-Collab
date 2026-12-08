/**
 * The number a learner sees for a lesson: its 1-based place among the
 * course's published lessons, ordered by `position`. `position` itself can
 * have gaps (drafts, deleted lessons), so it is never shown to learners.
 * Pass only the published lessons.
 */
export function numberLessons<T extends { position: number }>(published: T[]): Array<T & { number: number }> {
  return [...published]
    .sort((a, b) => a.position - b.position)
    .map((lesson, index) => ({ ...lesson, number: index + 1 }));
}
