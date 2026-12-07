import { beforeEach, describe, expect, it, vi } from "vitest";

/** requireAdmin: the database decides (is_admin), and every failure closes. */

let sub: string | null;
let isAdmin: { data: boolean | null; error: { message: string } | null };

const notFound = vi.fn(() => {
  throw new Error("NOT_FOUND");
});

vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  cache: <T,>(fn: T) => fn,
}));
vi.mock("next/navigation", () => ({ notFound }));
vi.mock("@/lib/supabase/server", () => ({
  createServerClient: async () => ({
    auth: { getClaims: async () => ({ data: sub ? { claims: { sub } } : null }) },
    rpc: async (name: string) => {
      if (name !== "is_admin") throw new Error(`unexpected rpc ${name}`);
      return isAdmin;
    },
  }),
}));

beforeEach(() => {
  sub = "11111111-1111-1111-1111-111111111111";
  isAdmin = { data: true, error: null };
  notFound.mockClear();
});

describe("requireAdmin", () => {
  it("returns for an admin", async () => {
    const { requireAdmin } = await import("@/lib/admin-auth");
    await expect(requireAdmin()).resolves.toBeUndefined();
    expect(notFound).not.toHaveBeenCalled();
  });

  it("404s when the database says the user is not an admin", async () => {
    isAdmin = { data: false, error: null };
    const { requireAdmin } = await import("@/lib/admin-auth");
    await expect(requireAdmin()).rejects.toThrow("NOT_FOUND");
  });

  it("404s when signed out, without asking the database", async () => {
    sub = null;
    const { requireAdmin } = await import("@/lib/admin-auth");
    await expect(requireAdmin()).rejects.toThrow("NOT_FOUND");
  });

  it("fails closed with an error (not a 404) when the check itself fails", async () => {
    isAdmin = { data: null, error: { message: "db down" } };
    const { requireAdmin } = await import("@/lib/admin-auth");
    await expect(requireAdmin()).rejects.toThrow("Could not check admin access: db down");
    expect(notFound).not.toHaveBeenCalled();
  });

  it("treats a missing answer as not admin", async () => {
    isAdmin = { data: null, error: null };
    const { requireAdmin } = await import("@/lib/admin-auth");
    await expect(requireAdmin()).rejects.toThrow("NOT_FOUND");
  });
});
