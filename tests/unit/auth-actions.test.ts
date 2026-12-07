import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The auth actions must fail closed: a failed service-role lookup returns the
 * generic error and never sends a code or signs anyone in. Supabase, cookies
 * and redirect are faked; the actions themselves are real.
 */

const GENERIC = "Something went wrong. Please try again.";

// Result of every `.maybeSingle()` on the admin client, set per test.
let lookup: { data: unknown; error: unknown };

const admin = {
  from: vi.fn(() => {
    const builder = {
      select: () => builder,
      eq: () => builder,
      update: () => builder,
      maybeSingle: async () => lookup,
      then: (resolve: (v: unknown) => void) => resolve({ error: null }),
    };
    return builder;
  }),
};

const auth = {
  signInWithOtp: vi.fn(async () => ({ error: null })),
  signInWithPassword: vi.fn(async () => ({ error: null })),
  getClaims: vi.fn(async () => ({
    data: { claims: { sub: "user-1", signup_complete: false } },
    error: null,
  })),
  updateUser: vi.fn(async () => ({ error: null })),
  refreshSession: vi.fn(async () => ({ error: null as unknown })),
  signOut: vi.fn(async () => ({ error: null })),
};

const cookieStore = {
  get: vi.fn((name: string) =>
    name === "signup_phone" ? { name, value: "+919812345678" } : undefined,
  ),
  set: vi.fn(),
  delete: vi.fn(),
};

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => admin }));
vi.mock("@/lib/supabase/server", () => ({ createServerClient: async () => ({ auth }) }));
vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`REDIRECT ${to}`);
  }),
}));

const actions = await import("@/app/(auth)/actions");

const failedLookup = { data: null, error: { message: "network down", code: "PGRST000" } };

beforeEach(() => {
  vi.clearAllMocks();
  lookup = failedLookup;
});

describe("a failed profile lookup fails closed", () => {
  it("startSignup sends no code and sets no cookie", async () => {
    const result = await actions.startSignup({
      phone: "98123 45678",
      email: "someone@test.local",
    });
    expect(result).toEqual({ ok: false, error: GENERIC });
    expect(auth.signInWithOtp).not.toHaveBeenCalled();
    expect(cookieStore.set).not.toHaveBeenCalled();
  });

  it("resendCode sends no code", async () => {
    const result = await actions.resendCode({ email: "someone@test.local" });
    expect(result).toEqual({ ok: false, error: GENERIC });
    expect(auth.signInWithOtp).not.toHaveBeenCalled();
  });

  it("startPasswordReset does not claim the account is missing", async () => {
    const result = await actions.startPasswordReset({ email: "someone@test.local" });
    expect(result).toEqual({ ok: false, error: GENERIC });
    expect(auth.signInWithOtp).not.toHaveBeenCalled();
  });

  it("signIn by mobile does not try a password", async () => {
    const result = await actions.signIn({ identifier: "98123 45678", password: "x" });
    expect(result).toEqual({ ok: false, error: GENERIC });
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
  });
});

describe("completeSignup when the session refresh fails", () => {
  it("signs out locally and asks the user to sign in, instead of redirecting", async () => {
    auth.refreshSession.mockResolvedValueOnce({ error: { message: "refresh failed" } });
    const result = await actions.completeSignup({
      fullName: "Test Learner",
      password: "password123",
    });
    expect(result).toEqual({
      ok: false,
      error: "Your account is ready, but we couldn't sign you in. Please sign in.",
    });
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("redirects to Discover when the refresh succeeds", async () => {
    await expect(
      actions.completeSignup({ fullName: "Test Learner", password: "password123" }),
    ).rejects.toThrow("REDIRECT /");
    expect(auth.signOut).not.toHaveBeenCalled();
  });
});
