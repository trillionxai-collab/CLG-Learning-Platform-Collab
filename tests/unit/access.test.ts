import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * getViewer: avatar signing is limited to the user's own folder (learners can
 * write any string to profiles.avatar_path), and hasAccess comes from the
 * database function.
 */

const USER_ID = "22222222-2222-2222-2222-222222222222";

let avatarPath: string | null;
let access: { data: boolean | null; error: unknown };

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
        single: async () => ({
          data: { full_name: "Test Learner", email: "l@test.local", role: "learner", avatar_path: avatarPath },
          error: null,
        }),
      };
      return b;
    },
    rpc: async () => access,
  }),
}));

beforeEach(() => {
  avatarPath = null;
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

  it("takes hasAccess from has_platform_access()", async () => {
    access = { data: true, error: null };
    const { getViewer } = await import("@/lib/access");
    expect((await getViewer()).hasAccess).toBe(true);
  });

  it("fails closed when the access lookup errors", async () => {
    access = { data: null, error: { message: "boom" } };
    const { getViewer } = await import("@/lib/access");
    await expect(getViewer()).rejects.toThrow("REDIRECT /auth");
  });
});
