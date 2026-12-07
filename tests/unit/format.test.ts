import { describe, expect, it } from "vitest";
import { formatClock, formatDuration, lessonCountLabel } from "@/lib/format";

describe("formatDuration", () => {
  it("shows hours and minutes", () => {
    expect(formatDuration(4 * 3600 + 30 * 60)).toBe("4h 30m");
    expect(formatDuration(3600)).toBe("1h 0m");
  });
  it("drops the hours under an hour", () => {
    expect(formatDuration(2000)).toBe("33m");
    expect(formatDuration(0)).toBe("0m");
  });
  it("rounds to the nearest minute", () => {
    expect(formatDuration(89)).toBe("1m");
    expect(formatDuration(3599)).toBe("1h 0m");
  });
});

describe("formatClock", () => {
  it("formats m:ss", () => {
    expect(formatClock(312)).toBe("5:12");
    expect(formatClock(59)).toBe("0:59");
    expect(formatClock(3725)).toBe("62:05");
  });
});

describe("lessonCountLabel", () => {
  it("pluralises", () => {
    expect(lessonCountLabel(1)).toBe("1 Lesson");
    expect(lessonCountLabel(4)).toBe("4 Lessons");
  });
});
