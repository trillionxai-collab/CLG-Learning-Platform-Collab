import { describe, expect, it } from "vitest";
import { numberLessons } from "@/lib/lesson-number";

describe("numberLessons", () => {
  it("numbers published lessons 1, 2, 3 even when positions have gaps", () => {
    // Positions 2 and 5 are drafts or deleted lessons and are not passed in.
    const lessons = [
      { id: "a", position: 1 },
      { id: "c", position: 3 },
      { id: "d", position: 4 },
    ];
    expect(numberLessons(lessons).map((l) => [l.id, l.number])).toEqual([
      ["a", 1],
      ["c", 2],
      ["d", 3],
    ]);
  });

  it("orders by position, not by the order given", () => {
    const lessons = [
      { id: "z", position: 9 },
      { id: "y", position: 4 },
    ];
    expect(numberLessons(lessons).map((l) => [l.id, l.number])).toEqual([
      ["y", 1],
      ["z", 2],
    ]);
  });

  it("keeps the other fields and does not change its input", () => {
    const lessons = [{ id: "a", position: 7, title: "A" }];
    expect(numberLessons(lessons)).toEqual([{ id: "a", position: 7, title: "A", number: 1 }]);
    expect(lessons[0]).toEqual({ id: "a", position: 7, title: "A" });
  });

  it("returns nothing for no lessons", () => {
    expect(numberLessons([])).toEqual([]);
  });
});
