import { describe, expect, it } from "vitest";
import { formatIndianMobile, normalizeIndianMobile } from "@/lib/phone";

describe("normalizeIndianMobile", () => {
  it.each([
    "98765 43210",
    "+91 98765 43210",
    "098765 43210",
    "919876543210",
  ])("normalises %j", (input) => {
    expect(normalizeIndianMobile(input)).toBe("+919876543210");
  });

  it.each(["12345 67890", "98765", "abc"])("rejects %j", (input) => {
    expect(normalizeIndianMobile(input)).toBeNull();
  });
});

describe("formatIndianMobile", () => {
  it("formats E.164 for display", () => {
    expect(formatIndianMobile("+919876543210")).toBe("+91 98765 43210");
  });
});
