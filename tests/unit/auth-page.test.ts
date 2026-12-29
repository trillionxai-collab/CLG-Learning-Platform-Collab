import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  guideVideoId: "vid" as string | undefined,
  signEmbedUrl: vi.fn(),
}));

vi.mock("@/lib/env.public", () => ({
  publicEnv: {
    get NEXT_PUBLIC_GUIDE_VIDEO_ID() {
      return mocks.guideVideoId;
    },
  },
}));
vi.mock("@/lib/bunny", () => ({ signEmbedUrl: mocks.signEmbedUrl }));
vi.mock("@/app/(auth)/auth/AuthForms", () => ({ AuthForms: () => null }));

import AuthPage from "@/app/(auth)/auth/page";

async function render(params: Record<string, string | string[]> = {}) {
  const element = await AuthPage({ searchParams: Promise.resolve(params) } as never);
  return (element as { props: { initialTab: string; guideEmbedUrl: string | null } }).props;
}

describe("which tab opens", () => {
  it.each([
    ["nothing", {}, "register"],
    ["login", { tab: "login" }, "login"],
    ["an unknown value", { tab: "x" }, "register"],
    ["a repeated value", { tab: ["login", "login"] }, "register"],
  ])("tab: %s", async (_label, params, tab) => {
    expect((await render(params as Record<string, string | string[]>)).initialTab).toBe(tab);
  });
});

describe("sign-in page guide video", () => {
  beforeEach(() => {
    mocks.guideVideoId = "vid";
    mocks.signEmbedUrl.mockReset();
  });

  it("passes the signed embed URL when Bunny is configured", async () => {
    mocks.signEmbedUrl.mockReturnValue("https://embed/vid");
    expect((await render()).guideEmbedUrl).toBe("https://embed/vid");
  });

  it("falls back to the plain thumbnail when Bunny is not connected yet", async () => {
    mocks.signEmbedUrl.mockImplementation(() => {
      throw new Error("Missing environment variable BUNNY_TOKEN_KEY.");
    });
    expect((await render()).guideEmbedUrl).toBeNull();
  });

  it("does not sign anything when no guide video is set", async () => {
    mocks.guideVideoId = undefined;
    expect((await render()).guideEmbedUrl).toBeNull();
    expect(mocks.signEmbedUrl).not.toHaveBeenCalled();
  });
});
