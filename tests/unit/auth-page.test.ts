import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ guideVideoUrl: undefined as string | undefined }));

vi.mock("@/lib/env.public", () => ({
  publicEnv: {
    get NEXT_PUBLIC_GUIDE_VIDEO_URL() {
      return mocks.guideVideoUrl;
    },
  },
}));
vi.mock("@/app/(auth)/auth/AuthForms", () => ({ AuthForms: () => null }));

import AuthPage from "@/app/(auth)/auth/page";

async function render() {
  const element = await AuthPage({ searchParams: Promise.resolve({}) } as never);
  return (element as { props: { guideVideoUrl: string | null } }).props;
}

describe("sign-in page guide video", () => {
  beforeEach(() => {
    mocks.guideVideoUrl = undefined;
  });

  it("passes the guide video URL through when it is set", async () => {
    mocks.guideVideoUrl = "https://res.cloudinary.com/demo/video/upload/guide.mp4";
    expect((await render()).guideVideoUrl).toBe("https://res.cloudinary.com/demo/video/upload/guide.mp4");
  });

  it("passes null when no guide video is set", async () => {
    expect((await render()).guideVideoUrl).toBeNull();
  });
});
