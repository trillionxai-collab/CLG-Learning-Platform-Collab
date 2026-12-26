import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({
  env: { BUNNY_LIBRARY_ID: "12345", BUNNY_TOKEN_KEY: "secret-key" },
}));

const NOW_MS = 1_800_000_000_500; // fractional second on purpose

beforeEach(() => {
  vi.spyOn(Date, "now").mockReturnValue(NOW_MS);
});
afterEach(() => vi.restoreAllMocks());

describe("signEmbedUrl", () => {
  it("builds a token-authenticated embed URL: sha256(key + videoId + expires)", async () => {
    const { signEmbedUrl } = await import("@/lib/bunny");
    const expires = Math.floor(NOW_MS / 1000) + 3600;
    const token = createHash("sha256").update(`secret-key` + `vid-1` + expires).digest("hex");
    expect(signEmbedUrl("vid-1")).toBe(
      `https://player.mediadelivery.net/embed/12345/vid-1?token=${token}&expires=${expires}`,
    );
  });

  it("uses an integer number of seconds and honours the ttl", async () => {
    const { signEmbedUrl } = await import("@/lib/bunny");
    const url = new URL(signEmbedUrl("vid-1", 60));
    const expires = url.searchParams.get("expires")!;
    expect(expires).toMatch(/^\d+$/);
    expect(Number(expires)).toBe(Math.floor(NOW_MS / 1000) + 60);
  });

  it("asks the player to start by itself only when told to", async () => {
    const { signEmbedUrl } = await import("@/lib/bunny");
    expect(signEmbedUrl("vid-1", 60, { autoplay: true })).toBe(`${signEmbedUrl("vid-1", 60)}&autoplay=true`);
    expect(signEmbedUrl("vid-1", 60)).not.toContain("autoplay");
  });

  it("signs the video id it is given", async () => {
    const { signEmbedUrl } = await import("@/lib/bunny");
    const a = new URL(signEmbedUrl("vid-a")).searchParams.get("token");
    const b = new URL(signEmbedUrl("vid-b")).searchParams.get("token");
    expect(a).not.toBe(b);
  });
});
