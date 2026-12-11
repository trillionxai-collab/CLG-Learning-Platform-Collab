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
  auth: {
    admin: {
      generateLink: vi.fn(async () => ({
        data: { properties: { hashed_token: "hashed-token" } },
        error: null as unknown,
      })),
    },
  },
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
  verifyOtp: vi.fn(async () => ({ error: null as unknown })),
};

const phoneCodes = {
  sendPhoneCode: vi.fn(async () => "sent"),
  checkPhoneCode: vi.fn(async () => "ok"),
  hasPhoneCode: vi.fn(async () => true),
  isPhoneVerified: vi.fn(async () => true),
  clearPhoneCode: vi.fn(async () => {}),
};

const cookieStore = {
  get: vi.fn((name: string) =>
    name === "signup_phone" ? { name, value: "+919812345678" } : undefined,
  ),
  set: vi.fn(),
  delete: vi.fn(),
};

vi.mock("@/lib/phone-codes", () => phoneCodes);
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
    const result = await actions.startPasswordReset({ identifier: "someone@test.local" });
    expect(result).toEqual({ ok: false, error: GENERIC });
    expect(auth.signInWithOtp).not.toHaveBeenCalled();
  });

  it("startPasswordReset by mobile sends no WhatsApp code", async () => {
    const result = await actions.startPasswordReset({ identifier: "98123 45678" });
    expect(result).toEqual({ ok: false, error: GENERIC });
    expect(phoneCodes.sendPhoneCode).not.toHaveBeenCalled();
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

const noProfile = { data: null, error: null };

describe("sign-up WhatsApp code", () => {
  it("startSignup sends the WhatsApp code to the mobile after the email code", async () => {
    lookup = noProfile;
    const result = await actions.startSignup({ phone: "98123 45678", email: "new@test.local" });
    expect(result).toEqual({ ok: true, whatsappSent: true });
    expect(auth.signInWithOtp).toHaveBeenCalled();
    expect(phoneCodes.sendPhoneCode).toHaveBeenCalledWith("+919812345678");
  });

  it("startSignup sends no WhatsApp code when the email code fails", async () => {
    lookup = noProfile;
    auth.signInWithOtp.mockResolvedValueOnce({ error: { status: 429 } } as never);
    const result = await actions.startSignup({ phone: "98123 45678", email: "new@test.local" });
    expect(result.ok).toBe(false);
    expect(phoneCodes.sendPhoneCode).not.toHaveBeenCalled();
  });

  it("startSignup still goes on when WhatsApp fails, and says so", async () => {
    lookup = noProfile;
    phoneCodes.sendPhoneCode.mockResolvedValueOnce("failed");
    const result = await actions.startSignup({ phone: "98123 45678", email: "new@test.local" });
    expect(result).toEqual({ ok: true, whatsappSent: false });
  });

  it("resendPhoneCode sends nothing for a mobile that never got a code", async () => {
    phoneCodes.hasPhoneCode.mockResolvedValueOnce(false);
    const result = await actions.resendPhoneCode();
    expect(result).toEqual({
      ok: false,
      error: "Your sign-up session has expired. Please sign up again.",
    });
    expect(phoneCodes.sendPhoneCode).not.toHaveBeenCalled();
  });

  it("resendPhoneCode resends to the sign-up mobile", async () => {
    expect(await actions.resendPhoneCode()).toEqual({ ok: true });
    expect(phoneCodes.sendPhoneCode).toHaveBeenCalledWith("+919812345678");
  });

  it("verifyPhoneOtp checks the code for the sign-up mobile", async () => {
    expect(await actions.verifyPhoneOtp({ code: "1234" })).toEqual({ ok: true });
    expect(phoneCodes.checkPhoneCode).toHaveBeenCalledWith("+919812345678", "1234");
  });

  it("verifyPhoneOtp: wrong code and locked phone", async () => {
    phoneCodes.checkPhoneCode.mockResolvedValueOnce("wrong");
    expect(await actions.verifyPhoneOtp({ code: "0000" })).toEqual({
      ok: false,
      error: "That code is wrong or has expired.",
    });
    phoneCodes.checkPhoneCode.mockResolvedValueOnce("locked");
    expect(await actions.verifyPhoneOtp({ code: "0000" })).toEqual({
      ok: false,
      error: "Too many wrong codes. Please try again tomorrow.",
    });
  });

  it("completeSignup refuses a mobile that wasn't verified", async () => {
    phoneCodes.isPhoneVerified.mockResolvedValueOnce(false);
    const result = await actions.completeSignup({ fullName: "Test", password: "password123" });
    expect(result).toEqual({ ok: false, error: "Verify your mobile number first." });
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("completeSignup clears the used WhatsApp code", async () => {
    await expect(
      actions.completeSignup({ fullName: "Test", password: "password123" }),
    ).rejects.toThrow("REDIRECT /");
    expect(phoneCodes.clearPhoneCode).toHaveBeenCalledWith("+919812345678");
  });
});

describe("password reset by mobile", () => {
  const registered = { data: { email: "learner@test.local", signup_completed_at: "2026-12-01" }, error: null };

  it("refuses a mobile with no account", async () => {
    lookup = noProfile;
    const result = await actions.startPasswordReset({ identifier: "98123 45678" });
    expect(result).toEqual({ ok: false, error: "No account found for this mobile number." });
    expect(phoneCodes.sendPhoneCode).not.toHaveBeenCalled();
  });

  it("sends a WhatsApp code to a registered mobile", async () => {
    lookup = registered;
    expect(await actions.startPasswordReset({ identifier: "+91 98123 45678" })).toEqual({ ok: true });
    expect(phoneCodes.sendPhoneCode).toHaveBeenCalledWith("+919812345678");
    expect(auth.signInWithOtp).not.toHaveBeenCalled();
  });

  it("asks to wait when a code was sent under a minute ago", async () => {
    lookup = registered;
    phoneCodes.sendPhoneCode.mockResolvedValueOnce("cooldown");
    expect(await actions.startPasswordReset({ identifier: "98123 45678" })).toEqual({
      ok: false,
      error: "A code was sent less than a minute ago. Please wait and try again.",
    });
  });

  it("the right code signs the account in", async () => {
    lookup = registered;
    expect(await actions.verifyResetOtp({ identifier: "98123 45678", token: "1234" })).toEqual({
      ok: true,
    });
    expect(phoneCodes.checkPhoneCode).toHaveBeenCalledWith("+919812345678", "1234");
    expect(admin.auth.admin.generateLink).toHaveBeenCalledWith({
      type: "magiclink",
      email: "learner@test.local",
    });
    expect(auth.verifyOtp).toHaveBeenCalledWith({ token_hash: "hashed-token", type: "magiclink" });
  });

  it("a wrong code signs nobody in", async () => {
    lookup = registered;
    phoneCodes.checkPhoneCode.mockResolvedValueOnce("wrong");
    expect(await actions.verifyResetOtp({ identifier: "98123 45678", token: "0000" })).toEqual({
      ok: false,
      error: "That code is wrong or has expired.",
    });
    expect(admin.auth.admin.generateLink).not.toHaveBeenCalled();
    expect(auth.verifyOtp).not.toHaveBeenCalled();
  });
});
