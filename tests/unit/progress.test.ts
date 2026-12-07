import { describe, expect, it } from "vitest";
import { advanceProgress, courseProgress, isLessonComplete } from "@/lib/progress";

const NOW = new Date("2026-12-07T12:00:00Z");
const ago = (seconds: number) => new Date(NOW.getTime() - seconds * 1000);

describe("advanceProgress", () => {
  it("normal play: watchedUntil follows the position and play time is added", () => {
    const prev = { watchedUntil: 100, lastPosition: 100, secondsWatched: 40, updatedAt: ago(15) };
    expect(advanceProgress(prev, 115, NOW)).toEqual({
      watchedUntil: 115,
      lastPosition: 115,
      secondsWatched: 55,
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
    const prev = { watchedUntil: 100, lastPosition: 100, secondsWatched: 0, updatedAt: ago(600) };
    expect(advanceProgress(prev, 164, NOW).watchedUntil).toBe(100);
    expect(advanceProgress(prev, 163, NOW).watchedUntil).toBe(163);
  });

  it("first report: no previous row gives no elapsed time and an allowance of 3 s", () => {
    const prev = { watchedUntil: 0, lastPosition: 0, secondsWatched: 0, updatedAt: null };
    expect(advanceProgress(prev, 2, NOW)).toEqual({ watchedUntil: 2, lastPosition: 2, secondsWatched: 0 });
    expect(advanceProgress(prev, 4, NOW).watchedUntil).toBe(0);
  });

  it("a clock that went backwards counts as no elapsed time", () => {
    const prev = { watchedUntil: 10, lastPosition: 10, secondsWatched: 0, updatedAt: ago(-20) };
    expect(advanceProgress(prev, 14, NOW).watchedUntil).toBe(10);
    expect(advanceProgress(prev, 13, NOW).watchedUntil).toBe(13);
  });

  it("a position that goes backwards adds no play time", () => {
    const prev = { watchedUntil: 100, lastPosition: 100, secondsWatched: 5, updatedAt: ago(10) };
    expect(advanceProgress(prev, 20, NOW).secondsWatched).toBe(5);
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
