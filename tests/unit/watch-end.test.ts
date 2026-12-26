import { describe, expect, it } from "vitest";
import { endState, resumePoint } from "@/lib/watch-end";

const lesson = (number: number, over: { locked?: boolean; done?: boolean } = {}) => ({
  id: `l${number}`,
  number,
  title: `Lesson ${number}`,
  locked: false,
  done: false,
  ...over,
});
const state = (lessons: ReturnType<typeof lesson>[], currentId: string, over: { autoplay?: boolean; credentialId?: string } = {}) =>
  endState({ lessons, currentId, autoplay: over.autoplay ?? true, credentialId: over.credentialId ?? null });

describe("endState", () => {
  const three = [lesson(1, { done: true }), lesson(2), lesson(3)];

  it("goes on to the next lesson, with a countdown only while Autoplay is on", () => {
    expect(state(three, "l1")).toEqual({ kind: "next", lesson: three[1], countdown: true });
    expect(state(three, "l1", { autoplay: false })).toEqual({ kind: "next", lesson: three[1], countdown: false });
  });

  it("stops at a locked next lesson", () => {
    const lessons = [lesson(1), lesson(2, { locked: true })];
    expect(state(lessons, "l1")).toEqual({ kind: "locked", lesson: lessons[1] });
  });

  it("after the last lesson: counts what is left and names the first", () => {
    const lessons = [lesson(1, { done: true }), lesson(2), lesson(3), lesson(4, { done: true })];
    expect(state(lessons, "l4")).toEqual({ kind: "left", count: 2, first: lessons[1] });
  });

  it("the current lesson counts only when it was saved as finished", () => {
    const skipped = [lesson(1, { done: true }), lesson(2)];
    expect(state(skipped, "l2")).toEqual({ kind: "left", count: 1, first: skipped[1] });
  });

  it("after the last lesson with everything finished: the certificate, if there is one", () => {
    const lessons = [lesson(1, { done: true }), lesson(2, { done: true })];
    expect(state(lessons, "l2", { credentialId: "CL-1" })).toEqual({ kind: "complete", credentialId: "CL-1" });
    expect(state(lessons, "l2")).toEqual({ kind: "complete", credentialId: null });
  });

  it("a locked lesson that is left leads to the unlock pop-up, not to a lesson that cannot play", () => {
    const lessons = [lesson(1, { locked: true }), lesson(2)];
    expect(state(lessons, "l2")).toEqual({ kind: "locked", lesson: lessons[0] });
  });
});

describe("resumePoint", () => {
  const seen = (lastPosition: number, watchedUntil: number, completed = false) => ({ lastPosition, watchedUntil, completed });

  it("starts at 0:00 when nothing was played, or when the lesson was finished at its end", () => {
    expect(resumePoint(undefined, 300)).toBe(0);
    expect(resumePoint(seen(300, 300, true), 300)).toBe(0);
  });

  it("carries on where the learner stopped", () => {
    expect(resumePoint(seen(120, 120), 300)).toBe(120);
    expect(resumePoint(seen(120, 300, true), 300)).toBe(120);
  });

  it("left at the end with parts skipped: goes back to the first part not watched", () => {
    expect(resumePoint(seen(300, 80), 300)).toBe(80);
    expect(resumePoint(seen(297, 0), 300)).toBe(0);
  });

  it("an unknown length never counts as the end", () => {
    expect(resumePoint(seen(40, 40), 0)).toBe(40);
  });
});
