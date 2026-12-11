import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The learner server actions take identity and access from the session, never
 * from their arguments, and gate resource files on access and status.
 */

let access: { userId: string; hasAccess: boolean };
let resource: {
  file_path: string;
  file_name?: string;
  allow_download?: boolean;
  status: string;
  courses: { status: string } | null;
} | null;

const createSignedUrl = vi.fn<(path: string, seconds: number, options?: unknown) => Promise<unknown>>(async () => ({
  data: { signedUrl: "https://signed.example/file?token=t" },
  error: null,
}));
const recordProgressFor = vi.fn(async () => ({ completed: false }));
const adminFrom = vi.fn(() => {
  const b = {
    select: () => b,
    eq: () => b,
    maybeSingle: async () => ({ data: resource, error: null }),
  };
  return b;
});

vi.mock("@/lib/access", () => ({ getUserAccess: async () => access }));
vi.mock("@/lib/progress-store", () => ({ recordProgressFor }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ from: adminFrom, storage: { from: () => ({ createSignedUrl }) } }),
}));

beforeEach(() => {
  access = { userId: "user-from-session", hasAccess: true };
  resource = {
    file_path: "course/a.pdf",
    file_name: "guide.pdf",
    allow_download: false,
    status: "published",
    courses: { status: "published" },
  };
  createSignedUrl.mockClear();
  recordProgressFor.mockClear();
  adminFrom.mockClear();
});

describe("getResourceUrl", () => {
  it("returns a 5-minute signed URL when the learner has access", async () => {
    const { getResourceUrl } = await import("@/app/(learner)/actions");
    await expect(getResourceUrl("r1")).resolves.toEqual({ url: "https://signed.example/file?token=t", download: false });
    expect(createSignedUrl).toHaveBeenCalledWith("course/a.pdf", 300);
  });

  it("signs a download (saved under the file name) when offline download is allowed", async () => {
    resource = { ...resource!, allow_download: true };
    const { getResourceUrl } = await import("@/app/(learner)/actions");
    await expect(getResourceUrl("r1")).resolves.toEqual({ url: "https://signed.example/file?token=t", download: true });
    expect(createSignedUrl).toHaveBeenCalledWith("course/a.pdf", 300, { download: "guide.pdf" });
  });

  it("throws without access, before touching the database or storage", async () => {
    access = { userId: "u", hasAccess: false };
    const { getResourceUrl } = await import("@/app/(learner)/actions");
    await expect(getResourceUrl("r1")).rejects.toThrow(/access/i);
    expect(adminFrom).not.toHaveBeenCalled();
    expect(createSignedUrl).not.toHaveBeenCalled();
  });

  it("does not sign a draft resource or one in an unpublished course", async () => {
    const { getResourceUrl } = await import("@/app/(learner)/actions");
    resource = { file_path: "a.pdf", status: "draft", courses: null };
    await expect(getResourceUrl("r1")).rejects.toThrow(/not found/i);
    resource = { file_path: "a.pdf", status: "published", courses: { status: "draft" } };
    await expect(getResourceUrl("r1")).rejects.toThrow(/not found/i);
    resource = null;
    await expect(getResourceUrl("r1")).rejects.toThrow(/not found/i);
    expect(createSignedUrl).not.toHaveBeenCalled();
  });

  it("signs a standalone published resource", async () => {
    resource = { file_path: "standalone.pdf", status: "published", courses: null };
    const { getResourceUrl } = await import("@/app/(learner)/actions");
    await expect(getResourceUrl("r1")).resolves.toMatchObject({ url: expect.stringContaining("signed.example") });
  });
});

describe("recordProgress", () => {
  it("uses the session's user and access, ignoring anything else", async () => {
    const { recordProgress } = await import("@/app/(learner)/actions");
    const input = { lessonId: "l1", positionSeconds: 10, userId: "someone-else", hasAccess: true } as {
      lessonId: string;
      positionSeconds: number;
    };
    await recordProgress(input);
    expect(recordProgressFor.mock.calls).toEqual([
      [{ userId: "user-from-session", hasAccess: true }, { lessonId: "l1", positionSeconds: 10 }],
    ]);
  });
});
