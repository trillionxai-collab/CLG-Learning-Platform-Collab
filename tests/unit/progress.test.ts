import { describe, expect, it } from "vitest";
import { advanceProgress, courseProgress, isLessonComplete, lessonPercent } from "@/lib/progress";

const NOW = new Date("2026-12-07T12:00:00Z");
const ago = (seconds: number) => new Date(NOW.getTime() - seconds * 1000);

describe("advanceProgress", () => {
  it("normal play: watchedUntil follows the position and play time is added", () => {
    const prev = { watchedUntil: 100, lastPosition: 100, secondsWatched: 100, updatedAt: ago(15) };
    expect(advanceProgress(prev, 115, NOW)).toEqual({
      watchedUntil: 115,
      lastPosition: 115,
      secondsWatched: 115,
    });
  });

  it("skip ahead: a jump past the allowance does not move watchedUntil", () => {
    const prev = { watchedUntil: 100, lastPosition: 100, secondsWatched: 40, updatedAt: ago(15) };
    const next = advanceProgress(prev, 400, NOW);
    expect(next.watchedUntil).toBe(100);
    expect(next.lastPosition).toBe(400);
    expect(next.secondsWatched).toBe(40);
  });

  it("rewatch: watching earlier material keeps watchedUntil and still adds play time", () => {
    const prev = { watchedUntil: 300, lastPosition: 50, secondsWatched: 10, updatedAt: ago(15) };
    expect(advanceProgress(prev, 65, NOW)).toEqual({
      watchedUntil: 300,
      lastPosition: 65,
      secondsWatched: 25,
    });
  });

  it("long pause: elapsed is capped at 30 s, so the allowance is 63 s", () => {
    const prev = { watchedUntil: 100, lastPosition: 100, secondsWatched: 100, updatedAt: ago(600) };
    expect(advanceProgress(prev, 164, NOW).watchedUntil).toBe(100);
    expect(advanceProgress(prev, 163, NOW).watchedUntil).toBe(163);
  });

  it("first report: no previous row gives no elapsed time and an allowance of 3 s", () => {
    const prev = { watchedUntil: 0, lastPosition: 0, secondsWatched: 0, updatedAt: null };
    expect(advanceProgress(prev, 2, NOW)).toEqual({ watchedUntil: 2, lastPosition: 2, secondsWatched: 0 });
    expect(advanceProgress(prev, 4, NOW).watchedUntil).toBe(0);
  });

  it("a clock that went backwards counts as no elapsed time", () => {
    const prev = { watchedUntil: 10, lastPosition: 10, secondsWatched: 10, updatedAt: ago(-20) };
    expect(advanceProgress(prev, 14, NOW).watchedUntil).toBe(10);
    expect(advanceProgress(prev, 13, NOW).watchedUntil).toBe(13);
  });

  it("a position that goes backwards adds no play time", () => {
    const prev = { watchedUntil: 100, lastPosition: 100, secondsWatched: 5, updatedAt: ago(10) };
    expect(advanceProgress(prev, 20, NOW).secondsWatched).toBe(5);
  });
});

describe("advanceProgress: cumulative cap", () => {
  /** Feeds reports `gapMs` apart, each `ahead` seconds past watchedUntil. */
  function rapid(ahead: number, gapMs: number, reports: number) {
    let state = { watchedUntil: 0, lastPosition: 0, secondsWatched: 0, updatedAt: null as Date | null };
    let now = NOW.getTime();
    for (let i = 0; i < reports; i++) {
      now += gapMs;
      const next = advanceProgress(state, state.watchedUntil + ahead, new Date(now));
      state = { ...next, updatedAt: new Date(now) };
      expect(state.watchedUntil).toBeLessThanOrEqual(2 * state.secondsWatched + 3);
    }
    return state;
  }

  it("rapid reports at watchedUntil+3 cannot creep ahead of real time", () => {
    const state = rapid(3, 500, 100);
    expect(state.watchedUntil).toBeLessThanOrEqual(3);
  });

  it("rapid reports at watchedUntil+4 cannot creep ahead of real time", () => {
    const state = rapid(4, 500, 100);
    expect(state.watchedUntil).toBeLessThanOrEqual(3);
  });

  it("one-second reports advance at most at twice real time", () => {
    const state = rapid(3, 1000, 100); // 100 s of real time
    expect(state.watchedUntil).toBeLessThanOrEqual(2 * 100 + 3);
  });

  it("never lowers an existing watchedUntil", () => {
    const prev = { watchedUntil: 300, lastPosition: 300, secondsWatched: 0, updatedAt: ago(1) };
    expect(advanceProgress(prev, 301, NOW).watchedUntil).toBe(300);
  });

  it("an honest viewer reporting every 15 s still reaches the end", () => {
    const duration = 312;
    let state = { watchedUntil: 0, lastPosition: 0, secondsWatched: 0, updatedAt: null as Date | null };
    let now = NOW.getTime();
    state = { ...advanceProgress(state, 0, new Date(now)), updatedAt: new Date(now) };
    for (let position = 15; position < duration + 15; position += 15) {
      now += 15_000;
      const next = advanceProgress(state, Math.min(position, duration), new Date(now));
      state = { ...next, updatedAt: new Date(now) };
    }
    expect(state.watchedUntil).toBe(duration);
    expect(isLessonComplete(state.watchedUntil, duration)).toBe(true);
  });
});

describe("isLessonComplete", () => {
  it("is true within 3 seconds of the end", () => {
    expect(isLessonComplete(597, 600)).toBe(true);
    expect(isLessonComplete(600, 600)).toBe(true);
    expect(isLessonComplete(596, 600)).toBe(false);
  });
  it("is false when the duration is unknown", () => {
    expect(isLessonComplete(10, 0)).toBe(false);
  });
});

describe("lessonPercent", () => {
  it("is how far the learner played, rounded down", () => {
    expect(lessonPercent(540, 600, false)).toBe(90);
    expect(lessonPercent(199, 200, false)).toBe(99);
    expect(lessonPercent(0, 600, false)).toBe(0);
  });
  it("is 100 only for a finished lesson", () => {
    expect(lessonPercent(600, 600, false)).toBe(99);
    expect(lessonPercent(900, 600, false)).toBe(99);
    expect(lessonPercent(597, 600, true)).toBe(100);
    expect(lessonPercent(0, 0, true)).toBe(100);
  });
  it("is unknown while the video's length is unknown", () => {
    expect(lessonPercent(30, 0, false)).toBeNull();
  });
});

describe("courseProgress", () => {
  it("counts only published lessons and rounds the percent down", () => {
    expect(courseProgress(["a", "b", "c"], ["a", "x"])).toEqual({ completed: 1, total: 3, percent: 33 });
  });
  it("is 0 for a course without lessons", () => {
    expect(courseProgress([], ["a"])).toEqual({ completed: 0, total: 0, percent: 0 });
  });
  it("reaches 100 when everything is done", () => {
    expect(courseProgress(["a", "b"], ["b", "a"])).toEqual({ completed: 2, total: 2, percent: 100 });
  });
});
