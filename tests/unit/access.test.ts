import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * getViewer: avatar signing is limited to the user's own folder (learners can
 * write any string to profiles.avatar_path), and hasAccess comes from the
 * database function.
 */

const USER_ID = "22222222-2222-2222-2222-222222222222";

let avatarPath: string | null;
let access: { data: boolean | null; error: unknown };
let profileResult: { data: unknown; error: unknown } | null; // null = a normal profile row

const createSignedUrl = vi.fn(async (path: string) => ({
  data: { signedUrl: `https://signed.example/${path}?token=t` },
}));
const redirect = vi.fn((to: string) => {
  throw new Error(`REDIRECT ${to}`);
});

vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  cache: <T,>(fn: T) => fn,
}));
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ storage: { from: () => ({ createSignedUrl }) } }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createServerClient: async () => ({
    auth: { getClaims: async () => ({ data: { claims: { sub: USER_ID } } }) },
    from: () => {
      const b = {
        select: () => b,
        eq: () => b,
        maybeSingle: async () =>
          profileResult ?? {
            data: { full_name: "Test Learner", email: "l@test.local", role: "learner", avatar_path: avatarPath },
            error: null,
          },
      };
      return b;
    },
    rpc: async () => access,
  }),
}));

beforeEach(() => {
  avatarPath = null;
  profileResult = null;
  access = { data: false, error: null };
  createSignedUrl.mockClear();
  redirect.mockClear();
});

describe("getViewer", () => {
  it("signs an avatar inside the user's own folder", async () => {
    avatarPath = `${USER_ID}/me.png`;
    const { getViewer } = await import("@/lib/access");
    const viewer = await getViewer();
    expect(createSignedUrl).toHaveBeenCalledWith(`${USER_ID}/me.png`, 3600);
    expect(viewer.avatarUrl).toContain(`${USER_ID}/me.png`);
  });

  it("does not sign a path outside the user's folder", async () => {
    avatarPath = "11111111-1111-1111-1111-111111111111/admin.png";
    const { getViewer } = await import("@/lib/access");
    const viewer = await getViewer();
    expect(createSignedUrl).not.toHaveBeenCalled();
    expect(viewer.avatarUrl).toBeNull();
  });

  it("emailVerified is true only when the profile has an email_verified_at", async () => {
    const { getViewer } = await import("@/lib/access");
    const row = { full_name: "T", email: "l@test.local", role: "learner", avatar_path: null };
    profileResult = { data: { ...row, email_verified_at: null }, error: null };
    expect((await getViewer()).emailVerified).toBe(false);
    profileResult = { data: { ...row, email_verified_at: "2026-12-01T00:00:00Z" }, error: null };
    expect((await getViewer()).emailVerified).toBe(true);
  });

  it("takes hasAccess from has_platform_access()", async () => {
    access = { data: true, error: null };
    const { getViewer } = await import("@/lib/access");
    expect((await getViewer()).hasAccess).toBe(true);
  });

  it("throws (no redirect, which would loop through the proxy) when the access lookup errors", async () => {
    access = { data: null, error: { message: "boom" } };
    const { getViewer } = await import("@/lib/access");
    await expect(getViewer()).rejects.toThrow("Could not check access: boom");
    expect(redirect).not.toHaveBeenCalled();
  });

  it("throws when the profile lookup errors", async () => {
    profileResult = { data: null, error: { message: "db down" } };
    const { getViewer } = await import("@/lib/access");
    await expect(getViewer()).rejects.toThrow("Could not load profile: db down");
    expect(redirect).not.toHaveBeenCalled();
  });

  it("sends a missing profile row through /auth/signout, which clears the session", async () => {
    profileResult = { data: null, error: null };
    const { getViewer } = await import("@/lib/access");
    await expect(getViewer()).rejects.toThrow("REDIRECT /auth/signout");
  });
});

describe("isOwnAvatarPath", () => {
  const OTHER = "11111111-1111-1111-1111-111111111111";

  it("accepts a plain file in the user's own folder", async () => {
    const { isOwnAvatarPath } = await import("@/lib/access");
    for (const name of ["me.png", "avatar_1-b.jpg", "x.jpeg", "x.webp"]) {
      expect(isOwnAvatarPath(USER_ID, `${USER_ID}/${name}`)).toBe(true);
    }
  });

  it("rejects traversal, encoding tricks, slashes, other folders and bad extensions", async () => {
    const { isOwnAvatarPath } = await import("@/lib/access");
    const bad: (string | null | undefined)[] = [
      null,
      undefined,
      "",
      `${USER_ID}/../${OTHER}/avatar.png`,
      `${USER_ID}/%2e%2e/${OTHER}/avatar.png`,
      `${USER_ID}/..%2f${OTHER}/avatar.png`,
      `${USER_ID}//avatar.png`,
      `${USER_ID}/sub/avatar.png`,
      `${USER_ID}\\..\\avatar.png`,
      `${USER_ID}/..\\${OTHER}\\avatar.png`,
      `${USER_ID}/a.png/../../${OTHER}/b.png`,
      `${OTHER}/avatar.png`,
      `${USER_ID}`,
      `${USER_ID}/`,
      `${USER_ID}/avatar.gif`,
      `${USER_ID}/avatar.svg`,
      `${USER_ID}/avatar.png.exe`,
      `${USER_ID}/.png`,
      `${USER_ID}/avatar`,
      ` ${USER_ID}/avatar.png`,
    ];
    for (const path of bad) expect(isOwnAvatarPath(USER_ID, path), String(path)).toBe(false);
  });

  it("getViewer does not sign a traversal path", async () => {
    avatarPath = `${USER_ID}/../${OTHER}/avatar.png`;
    const { getViewer } = await import("@/lib/access");
    expect((await getViewer()).avatarUrl).toBeNull();
    expect(createSignedUrl).not.toHaveBeenCalled();
  });
});

describe("canWatchLesson", () => {
  const cases: [hasAccess: boolean, isFreePreview: boolean, expected: boolean][] = [
    [false, false, false],
    [false, true, true],
    [true, false, true],
    [true, true, true],
  ];
  for (const [hasAccess, isFreePreview, expected] of cases) {
    it(`published lesson, hasAccess=${hasAccess}, free preview=${isFreePreview} -> ${expected}`, async () => {
      const { canWatchLesson } = await import("@/lib/access");
      expect(canWatchLesson({ hasAccess }, { status: "published", is_free_preview: isFreePreview })).toBe(expected);
    });
  }

  it("a draft lesson is never watchable", async () => {
    const { canWatchLesson } = await import("@/lib/access");
    for (const hasAccess of [true, false]) {
      for (const isFreePreview of [true, false]) {
        expect(canWatchLesson({ hasAccess }, { status: "draft", is_free_preview: isFreePreview })).toBe(false);
      }
    }
  });
});
