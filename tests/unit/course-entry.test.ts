import { describe, expect, it } from "vitest";
import { discoverOrder, entryLesson } from "@/lib/course-entry";

const lesson = (id: string, number: number, isFreePreview = false) => ({
  id,
  number,
  isFreePreview,
  durationSeconds: 200,
});
const LESSONS = [lesson("a", 1), lesson("b", 2, true), lesson("c", 3)];
const none = new Set<string>();

describe("entryLesson", () => {
  it("with access: the first unfinished lesson", () => {
    expect(entryLesson(LESSONS, new Set(["a"]), true)?.id).toBe("b");
    // Finished out of order: the gap comes first.
    expect(entryLesson(LESSONS, new Set(["a", "c"]), true)?.id).toBe("b");
  });

  it("with access: lesson 1 when nothing or everything is finished", () => {
    expect(entryLesson(LESSONS, none, true)?.id).toBe("a");
    expect(entryLesson(LESSONS, new Set(["a", "b", "c"]), true)?.id).toBe("a");
  });

  it("without access: the free preview, or lesson 1 when none is marked", () => {
    expect(entryLesson(LESSONS, none, false)?.id).toBe("b");
    expect(entryLesson(LESSONS, new Set(["b"]), false)?.id).toBe("b");
    expect(entryLesson([lesson("a", 1), lesson("c", 2)], none, false)?.id).toBe("a");
  });

  it("no lessons: nothing to open", () => {
    expect(entryLesson([], none, true)).toBeNull();
    expect(entryLesson([], none, false)).toBeNull();
  });
});

describe("discoverOrder", () => {
  const course = (id: string) => ({ id, lessons: [lesson(`${id}1`, 1, true), lesson(`${id}2`, 2)] });
  const COURSES = [course("x"), course("y"), course("z"), { id: "empty", lessons: [] }];
  const row = (lessonId: string, updatedAt: string, watchedUntil = 0, completed = false) => ({
    lessonId,
    updatedAt,
    watchedUntil,
    completed,
  });
  const order = (progress: ReturnType<typeof row>[], hasAccess = true) =>
    discoverOrder(COURSES, progress, hasAccess).map((c) => [c.id, c.entry?.lessonId ?? null, c.resume?.percent ?? null]);

  it("keeps the admin's order, each course at lesson 1, when nothing was watched", () => {
    expect(order([])).toEqual([
      ["x", "x1", null],
      ["y", "y1", null],
      ["z", "z1", null],
      ["empty", null, null],
    ]);
  });

  it("puts the unfinished course watched last first, and only that one resumes", () => {
    expect(order([row("y1", "2026-12-01", 100), row("z1", "2026-12-02", 50)])).toEqual([
      ["z", "z1", 25],
      ["x", "x1", null],
      ["y", "y1", null],
      ["empty", null, null],
    ]);
  });

  it("resumes at the next lesson, at 0%, when the last one was finished", () => {
    expect(order([row("y1", "2026-12-01", 200, true)])[0]).toEqual(["y", "y2", 0]);
  });

  it("a finished course does not resume and keeps its place", () => {
    const finished = [row("y1", "2026-12-03", 200, true), row("y2", "2026-12-04", 200, true)];
    expect(order(finished).map(([id]) => id)).toEqual(["x", "y", "z", "empty"]);
    expect(order([...finished, row("z1", "2026-12-01", 20)])[0]).toEqual(["z", "z1", 10]);
  });

  it("without access, only an unfinished free preview resumes", () => {
    expect(order([row("y1", "2026-12-01", 100)], false)[0]).toEqual(["y", "y1", 50]);
    expect(order([row("y1", "2026-12-01", 200, true)], false)[0]).toEqual(["x", "x1", null]);
  });
});
