import { describe, expect, it } from "vitest";
import { safeReturnTo } from "@/lib/return-to";

const F = "/admin/content?tab=resources";

describe("safeReturnTo", () => {
  it("keeps a path inside the content admin", () => {
    expect(safeReturnTo("/admin/content/courses/abc", F)).toBe("/admin/content/courses/abc");
    expect(safeReturnTo("/admin/content", F)).toBe("/admin/content");
    expect(safeReturnTo("/admin/content?tab=courses", F)).toBe("/admin/content?tab=courses");
  });

  it.each([
    ["another site", "https://evil.test"],
    ["a protocol-relative url", "//evil.test"],
    ["a look-alike prefix with ..", "/admin/contentx/../../x"],
    ["dot segments under the prefix", "/admin/content/../../learn"],
    ["a double slash under the prefix", "/admin/content//evil.test"],
    ["a backslash", "/admin/content/\\evil.test"],
    ["another app page", "/learn"],
    ["nothing", undefined],
    ["a list of values", ["/admin/content"]],
  ])("falls back for %s", (_name, value) => {
    expect(safeReturnTo(value, F)).toBe(F);
  });
});
