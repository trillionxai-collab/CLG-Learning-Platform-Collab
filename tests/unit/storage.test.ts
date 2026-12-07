import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env.public", () => ({
  publicEnv: { NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321" },
}));

describe("publicUrl", () => {
  it("builds the plain public URL, with no signing", async () => {
    const { publicUrl } = await import("@/lib/storage");
    const url = publicUrl("thumbnails", "courses/a b/thumb.png");
    expect(url).toBe(
      "http://127.0.0.1:54321/storage/v1/object/public/thumbnails/courses/a%20b/thumb.png",
    );
    expect(url).not.toContain("token=");
    expect(url).not.toContain("/sign/");
  });
});
