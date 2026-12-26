import { describe, expect, it } from "vitest";
import { formatBytes, formatClock, formatDuration, formatWatchTime, lessonCountLabel } from "@/lib/format";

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

describe("formatWatchTime", () => {
  it("shows seconds, then minutes, then hours, always rounded down", () => {
    expect(formatWatchTime(0)).toBe("0 sec");
    expect(formatWatchTime(45)).toBe("45 sec");
    expect(formatWatchTime(60)).toBe("1m");
    expect(formatWatchTime(720)).toBe("12m");
    expect(formatWatchTime(3599)).toBe("59m");
    expect(formatWatchTime(3900)).toBe("1h 5m");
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

describe("formatBytes", () => {
  it("scales to B, KB, MB and GB", () => {
    expect(formatBytes(900)).toBe("900 B");
    expect(formatBytes(1024)).toBe("1 KB");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(2516582)).toBe("2.4 MB");
    expect(formatBytes(15 * 1024 * 1024)).toBe("15 MB");
    expect(formatBytes(1024 ** 3)).toBe("1 GB");
  });
});

describe("formatLearned", () => {
  it("shows hours, with one decimal under 10 hours", async () => {
    const { formatLearned } = await import("@/lib/format");
    expect(formatLearned(0)).toBe("0h");
    expect(formatLearned(1800)).toBe("0.5h");
    expect(formatLearned(3600)).toBe("1h");
    expect(formatLearned(5400)).toBe("1.5h");
    expect(formatLearned(12 * 3600 + 1000)).toBe("12h");
  });
});

describe("dates", () => {
  it("formats in Indian time as 'Nov 27, 2026' and 'Nov 2026'", async () => {
    const { formatDate, formatMonthYear } = await import("@/lib/format");
    // 20:00 UTC on Nov 30 is already Dec 1 in India.
    expect(formatDate("2026-11-27T10:00:00Z")).toBe("Nov 27, 2026");
    expect(formatMonthYear("2026-11-30T20:00:00Z")).toBe("Dec 2026");
  });
});

describe("purchaseLine", () => {
  it("joins the known parts with bullets", async () => {
    const { purchaseLine } = await import("@/lib/format");
    expect(
      purchaseLine({ date: "2026-11-27T10:00:00Z", method: "upi", receiptNo: "CL-2026-000001" }),
    ).toBe("Single platform fee • Nov 27, 2026 • UPI • CL-2026-000001");
  });

  it("leaves out a missing method or receipt without a stray bullet", async () => {
    const { purchaseLine } = await import("@/lib/format");
    const line = purchaseLine({ date: "2026-11-27T10:00:00Z", method: null, receiptNo: "CL-2026-000001" });
    expect(line).toBe("Single platform fee • Nov 27, 2026 • CL-2026-000001");
    expect(line).not.toMatch(/null|• •/);
    expect(purchaseLine({ date: "2026-11-27T10:00:00Z", method: null, receiptNo: null })).toBe(
      "Single platform fee • Nov 27, 2026",
    );
  });
});

describe("formatPaymentMethod", () => {
  it("names the common Razorpay methods and tidies others", async () => {
    const { formatPaymentMethod } = await import("@/lib/format");
    expect(formatPaymentMethod("upi")).toBe("UPI");
    expect(formatPaymentMethod("card")).toBe("Card");
    expect(formatPaymentMethod("netbanking")).toBe("Net Banking");
    expect(formatPaymentMethod("emi")).toBe("Emi");
    expect(formatPaymentMethod(null)).toBeNull();
    expect(formatPaymentMethod("")).toBeNull();
  });
});

describe("timeAgo", () => {
  const now = new Date("2026-12-07T12:00:00Z");
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();

  it("counts minutes, hours and days", async () => {
    const { timeAgo } = await import("@/lib/format");
    expect(timeAgo(ago(20_000), now)).toBe("just now");
    expect(timeAgo(ago(60_000), now)).toBe("1 min ago");
    expect(timeAgo(ago(14 * 60_000), now)).toBe("14 mins ago");
    expect(timeAgo(ago(60 * 60_000), now)).toBe("1 hour ago");
    expect(timeAgo(ago(3 * 3_600_000), now)).toBe("3 hours ago");
    expect(timeAgo(ago(30 * 3_600_000), now)).toBe("Yesterday");
  });

  it("falls back to the date after two days, and never goes negative", async () => {
    const { timeAgo } = await import("@/lib/format");
    expect(timeAgo("2026-12-01T10:00:00Z", now)).toBe("Dec 1, 2026");
    expect(timeAgo(ago(-5_000), now)).toBe("just now");
  });
});
