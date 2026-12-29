import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The auth actions must fail closed: a failed service-role lookup returns the
 * generic error and never sends a code or creates anyone. Supabase, cookies
 * and redirect are faked; the actions themselves are real.
 */

const GENERIC = "Something went wrong. Please try again.";
const WRONG_CODE = "That code is wrong or has expired.";
const MOBILE_TAKEN = "This mobile number is already registered. Please log in instead.";
const EMAIL_TAKEN = "This email is already registered. Please log in instead.";
const SIGN_IN_AGAIN = "Your account is ready, but we couldn't log you in. Please log in.";
const NOT_HUMAN = "We couldn't check that you're human. Please try again.";

type Row = { data: unknown; error: unknown };

// Result of every `.maybeSingle()` on the admin client, set per test. A test
// that needs different answers in turn (mobile owner, then email owner)
// fills `lookups`; each call takes the first one, then falls back to `lookup`.
let lookup: Row;
let lookups: Row[];
let updateError: unknown;
const updates: Record<string, unknown>[] = [];
const eqs: [string, unknown][] = [];

const admin = {
  auth: {
    admin: {
      generateLink: vi.fn(async () => ({
        data: { properties: { hashed_token: "hashed-token" } },
        error: null as unknown,
      })),
      createUser: vi.fn<(attrs: unknown) => Promise<{ data: { user: { id: string } | null }; error: unknown }>>(
        async () => ({ data: { user: { id: "new-user" } }, error: null }),
      ),
      deleteUser: vi.fn<(id: string) => Promise<{ error: unknown }>>(async () => ({ error: null })),
    },
  },
  from: vi.fn(() => {
    const builder = {
      select: () => builder,
      eq: (column: string, value: unknown) => {
        eqs.push([column, value]);
        return builder;
      },
      update: (values: Record<string, unknown>) => {
        updates.push(values);
        return builder;
      },
      maybeSingle: async () => lookups.shift() ?? lookup,
      then: (resolve: (v: unknown) => void) => resolve({ error: updateError }),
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
  signOut: vi.fn(async () => ({ error: null })),
  verifyOtp: vi.fn(async () => ({ error: null as unknown })),
  updateUser: vi.fn(async () => ({ error: null as unknown })),
};

const cookieJar = new Map<string, string>();
const cookieStore = {
  get: (name: string) => (cookieJar.has(name) ? { name, value: cookieJar.get(name)! } : undefined),
  set: vi.fn((name: string, value: string) => void cookieJar.set(name, value)),
  delete: vi.fn((name: string) => void cookieJar.delete(name)),
};

const phoneCodes = {
  sendPhoneCode: vi.fn(async () => "sent"),
  checkPhoneCode: vi.fn(async () => "ok"),
  hasPhoneCode: vi.fn(async () => true),
  clearPhoneCode: vi.fn(async () => {}),
  PASSWORD_RESET_SECONDS: 900,
  signPasswordReset: (userId: string) => `allowed-${userId}`,
  checkPasswordReset: (userId: string, value: string | undefined) => value === `allowed-${userId}`,
};

const turnstile = { verifyCaptcha: vi.fn(async (token: unknown) => token !== "bad") };

// The window in which the sign-in hook lets a code open an unproven account.
const codeSignIn = {
  withCodeSignIn: vi.fn(async (_userId: string, run: () => Promise<unknown>) => {
    const before = auth.verifyOtp.mock.calls.length;
    const result = await run();
    signedInInside = auth.verifyOtp.mock.calls.length > before;
    return result;
  }),
};
let signedInInside = false;

vi.mock("@/lib/code-sign-in", () => codeSignIn);
vi.mock("@/lib/turnstile", () => turnstile);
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

const failedLookup: Row = { data: null, error: { message: "network down", code: "PGRST000" } };
const noProfile: Row = { data: null, error: null };
const completedProfile: Row = { data: { id: "u-1", signup_completed_at: "2026-12-01" }, error: null };
const staleProfile: Row = { data: { id: "stale-1", signup_completed_at: null }, error: null };

beforeEach(() => {
  vi.clearAllMocks();
  lookup = failedLookup;
  lookups = [];
  updateError = null;
  updates.length = 0;
  eqs.length = 0;
  cookieJar.clear();
  signedInInside = false;
});

describe("a failed profile lookup fails closed", () => {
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

  it("startSignup sends no code", async () => {
    const result = await actions.startSignup({
      fullName: "Asha",
      phone: "98123 45678",
      email: "someone@test.local",
    });
    expect(result).toEqual({ ok: false, error: GENERIC });
    expect(phoneCodes.sendPhoneCode).not.toHaveBeenCalled();
  });
});

describe("signIn", () => {
  it("an account without a finished sign-up is signed out and told the usual wrong-credentials message", async () => {
    const result = await actions.signIn({ identifier: "old@test.local", password: "password123" });
    expect(result).toEqual({ ok: false, error: "Incorrect email/mobile or password." });
    expect(auth.signOut).toHaveBeenCalled();
  });
});

describe("startSignup", () => {
  const input = { fullName: "Asha Rao", phone: "98123 45678", email: "asha@test.local" };

  it("sends the WhatsApp code and nothing else when both are free", async () => {
    lookups = [noProfile, noProfile];
    expect(await actions.startSignup(input)).toEqual({ ok: true, whatsappSent: true });
    expect(phoneCodes.sendPhoneCode).toHaveBeenCalledWith("+919812345678");
    expect(auth.signInWithOtp).not.toHaveBeenCalled();
    expect(admin.auth.admin.createUser).not.toHaveBeenCalled();
  });

  it("refuses a registered mobile and sends no code", async () => {
    lookups = [completedProfile];
    expect(await actions.startSignup(input)).toEqual({ ok: false, error: MOBILE_TAKEN });
    expect(phoneCodes.sendPhoneCode).not.toHaveBeenCalled();
  });

  it("refuses an email on a finished account and sends no code", async () => {
    lookups = [noProfile, completedProfile];
    expect(await actions.startSignup(input)).toEqual({ ok: false, error: EMAIL_TAKEN });
    expect(phoneCodes.sendPhoneCode).not.toHaveBeenCalled();
  });

  it("allows an email held only by an unfinished old sign-up", async () => {
    lookups = [noProfile, staleProfile];
    expect(await actions.startSignup(input)).toEqual({ ok: true, whatsappSent: true });
  });

  it("looks the email up in lower case with the spaces trimmed", async () => {
    lookups = [noProfile, noProfile];
    await actions.startSignup({ ...input, email: "  Asha@Test.LOCAL " });
    expect(eqs).toContainEqual(["email", "asha@test.local"]);
  });

  it("goes on when WhatsApp fails, and says so", async () => {
    lookups = [noProfile, noProfile];
    phoneCodes.sendPhoneCode.mockResolvedValueOnce("failed");
    expect(await actions.startSignup(input)).toEqual({ ok: true, whatsappSent: false });
  });

  it("counts a code still in its 60-second wait as sent", async () => {
    lookups = [noProfile, noProfile];
    phoneCodes.sendPhoneCode.mockResolvedValueOnce("cooldown");
    expect(await actions.startSignup(input)).toEqual({ ok: true, whatsappSent: true });
  });

  it("stops when the number has had its daily limit of codes", async () => {
    lookups = [noProfile, noProfile];
    phoneCodes.sendPhoneCode.mockResolvedValueOnce("limit");
    expect(await actions.startSignup(input)).toEqual({
      ok: false,
      error: "Too many codes for this number today. Please try again tomorrow.",
    });
  });

  it("rejects an empty name, a bad email and a bad mobile before any lookup", async () => {
    expect((await actions.startSignup({ ...input, fullName: "  " })).ok).toBe(false);
    expect((await actions.startSignup({ ...input, email: "nope" })).ok).toBe(false);
    expect((await actions.startSignup({ ...input, phone: "123" })).ok).toBe(false);
    expect(admin.from).not.toHaveBeenCalled();
  });
});

describe("resendPhoneCode", () => {
  it("sends nothing for a mobile that never got a first code", async () => {
    phoneCodes.hasPhoneCode.mockResolvedValueOnce(false);
    const result = await actions.resendPhoneCode({ phone: "98123 45678" });
    expect(result.ok).toBe(false);
    expect(phoneCodes.sendPhoneCode).not.toHaveBeenCalled();
  });

  it("resends to the mobile it is given", async () => {
    expect(await actions.resendPhoneCode({ phone: "98123 45678" })).toEqual({ ok: true });
    expect(phoneCodes.sendPhoneCode).toHaveBeenCalledWith("+919812345678");
  });

  it("rejects a bad mobile", async () => {
    expect((await actions.resendPhoneCode({ phone: "123" })).ok).toBe(false);
    expect(phoneCodes.sendPhoneCode).not.toHaveBeenCalled();
  });
});

describe("completeSignup", () => {
  const input = {
    fullName: "Asha Rao",
    email: "  Asha@Test.LOCAL ",
    password: "password123",
    phone: "98123 45678",
    code: "1234",
  };

  it("creates the account, finishes the profile, clears the code, signs in and goes to Discover", async () => {
    lookups = [noProfile, noProfile];
    await expect(actions.completeSignup(input)).rejects.toThrow("REDIRECT /");
    expect(admin.auth.admin.createUser).toHaveBeenCalledWith({
      email: "asha@test.local",
      password: "password123",
      email_confirm: true,
    });
    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatchObject({ full_name: "Asha Rao", phone: "+919812345678" });
    expect(typeof updates[0].signup_completed_at).toBe("string");
    expect(updates[0]).not.toHaveProperty("email_verified_at");
    expect(phoneCodes.clearPhoneCode).toHaveBeenCalledWith("+919812345678");
    expect(admin.auth.admin.generateLink).toHaveBeenCalledWith({ type: "magiclink", email: "asha@test.local" });
    expect(auth.verifyOtp).toHaveBeenCalledWith({ token_hash: "hashed-token", type: "magiclink" });
    expect(codeSignIn.withCodeSignIn).toHaveBeenCalledWith("new-user", expect.any(Function));
    expect(signedInInside).toBe(true);
  });

  it("asks the user to sign in when the sign-in can't be allowed", async () => {
    lookups = [noProfile, noProfile];
    codeSignIn.withCodeSignIn.mockRejectedValueOnce(new Error("down"));
    expect(await actions.completeSignup(input)).toEqual({ ok: false, error: SIGN_IN_AGAIN });
    expect(admin.auth.admin.deleteUser).not.toHaveBeenCalled();
  });

  it.each([
    ["wrong", WRONG_CODE],
    ["expired", WRONG_CODE],
    ["locked", "Too many wrong codes. Please try again tomorrow."],
  ])("with a %s code, does not even look up whether the mobile or email is taken", async (code, error) => {
    lookups = [completedProfile];
    phoneCodes.checkPhoneCode.mockResolvedValueOnce(code);
    expect(await actions.completeSignup(input)).toEqual({ ok: false, error });
    expect(admin.from).not.toHaveBeenCalled();
  });

  it("with the right code, refuses a mobile or email taken since the code was sent", async () => {
    lookups = [completedProfile];
    expect(await actions.completeSignup(input)).toEqual({ ok: false, error: MOBILE_TAKEN });
    lookups = [noProfile, completedProfile];
    expect(await actions.completeSignup(input)).toEqual({ ok: false, error: EMAIL_TAKEN });
    expect(admin.auth.admin.createUser).not.toHaveBeenCalled();
  });

  it("creates nobody for a wrong or locked code", async () => {
    lookups = [noProfile, noProfile];
    phoneCodes.checkPhoneCode.mockResolvedValueOnce("wrong");
    expect(await actions.completeSignup(input)).toEqual({ ok: false, error: WRONG_CODE });
    lookups = [noProfile, noProfile];
    phoneCodes.checkPhoneCode.mockResolvedValueOnce("locked");
    expect(await actions.completeSignup(input)).toEqual({
      ok: false,
      error: "Too many wrong codes. Please try again tomorrow.",
    });
    expect(admin.auth.admin.createUser).not.toHaveBeenCalled();
  });

  it("deletes an unfinished old account with the same email before creating the new one", async () => {
    lookups = [noProfile, staleProfile];
    await expect(actions.completeSignup(input)).rejects.toThrow("REDIRECT /");
    expect(admin.auth.admin.deleteUser).toHaveBeenCalledWith("stale-1");
    expect(admin.auth.admin.deleteUser.mock.invocationCallOrder[0]).toBeLessThan(
      admin.auth.admin.createUser.mock.invocationCallOrder[0],
    );
  });

  it("deletes the new account and says the mobile is taken when someone else saved it first", async () => {
    lookups = [noProfile, noProfile];
    updateError = { code: "23505", message: "duplicate key" };
    expect(await actions.completeSignup(input)).toEqual({ ok: false, error: MOBILE_TAKEN });
    expect(admin.auth.admin.deleteUser).toHaveBeenCalledWith("new-user");
  });

  it("deletes the new account on any other profile error", async () => {
    lookups = [noProfile, noProfile];
    updateError = { code: "XX000", message: "boom" };
    expect(await actions.completeSignup(input)).toEqual({ ok: false, error: GENERIC });
    expect(admin.auth.admin.deleteUser).toHaveBeenCalledWith("new-user");
  });

  it("says the email is taken when Supabase refuses to create it, and deletes nobody", async () => {
    lookups = [noProfile, noProfile];
    admin.auth.admin.createUser.mockResolvedValueOnce({
      data: { user: null },
      error: { code: "email_exists" },
    });
    expect(await actions.completeSignup(input)).toEqual({ ok: false, error: EMAIL_TAKEN });
    expect(admin.auth.admin.deleteUser).not.toHaveBeenCalled();
  });

  it("keeps the finished account when only the sign-in fails", async () => {
    lookups = [noProfile, noProfile];
    auth.verifyOtp.mockResolvedValueOnce({ error: { message: "nope" } });
    expect(await actions.completeSignup(input)).toEqual({ ok: false, error: SIGN_IN_AGAIN });
    expect(admin.auth.admin.deleteUser).not.toHaveBeenCalled();
  });

  it("checks the name and the password before touching anything", async () => {
    expect((await actions.completeSignup({ ...input, fullName: " " })).ok).toBe(false);
    expect(await actions.completeSignup({ ...input, password: "short" })).toEqual({
      ok: false,
      error: "At least 8 characters",
    });
    expect(admin.from).not.toHaveBeenCalled();
  });
});

describe("password reset by email", () => {
  const verified = { data: { id: "u-1", signup_completed_at: "2026-12-01", email_verified_at: "2026-12-01" }, error: null };
  const unverified = { data: { id: "u-1", signup_completed_at: "2026-12-01", email_verified_at: null }, error: null };

  it("sends a code to a verified email", async () => {
    lookup = verified;
    expect(await actions.startPasswordReset({ identifier: "me@test.local" })).toEqual({ ok: true });
    expect(auth.signInWithOtp).toHaveBeenCalled();
  });

  it("refuses an unverified email, points to the mobile, and sends nothing", async () => {
    lookup = unverified;
    expect(await actions.startPasswordReset({ identifier: "me@test.local" })).toEqual({
      ok: false,
      error: "This email isn't verified. Use your mobile number to reset.",
    });
    expect(auth.signInWithOtp).not.toHaveBeenCalled();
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

describe("CAPTCHA on sends", () => {
  const signup = { fullName: "Asha Rao", phone: "98123 45678", email: "asha@test.local" };

  it("startSignup looks nothing up and sends nothing when it fails", async () => {
    expect(await actions.startSignup({ ...signup, captchaToken: "bad" })).toEqual({ ok: false, error: NOT_HUMAN });
    expect(admin.from).not.toHaveBeenCalled();
    expect(phoneCodes.sendPhoneCode).not.toHaveBeenCalled();
  });

  it.each(["98123 45678", "me@test.local"])("startPasswordReset for %s does the same", async (identifier) => {
    expect(await actions.startPasswordReset({ identifier, captchaToken: "bad" })).toEqual({
      ok: false,
      error: NOT_HUMAN,
    });
    expect(admin.from).not.toHaveBeenCalled();
    expect(phoneCodes.sendPhoneCode).not.toHaveBeenCalled();
    expect(auth.signInWithOtp).not.toHaveBeenCalled();
  });

  it("checks the token the form sent", async () => {
    lookups = [noProfile, noProfile];
    await actions.startSignup({ ...signup, captchaToken: "tok-1" });
    expect(turnstile.verifyCaptcha).toHaveBeenCalledWith("tok-1");
  });
});

it("logging out ends the session and opens the Login tab", async () => {
  await expect(actions.signOut()).rejects.toThrow(/^REDIRECT \/auth\?tab=login$/);
  expect(auth.signOut).toHaveBeenCalled();
});

describe("a new password needs a code just checked", () => {
  const input = { password: "newpass123", confirm: "newpass123" };
  const EXPIRED = "Your reset session has expired. Please start again.";
  const byMobile = { data: { id: "user-1", email: "me@test.local", signup_completed_at: "2026-12-01" }, error: null };
  const byEmail = (verified: string | null) => ({
    data: { id: "user-1", signup_completed_at: "2026-12-01", email_verified_at: verified },
    error: null,
  });

  it("a signed-in session alone cannot set one", async () => {
    await expect(actions.setNewPassword(input)).resolves.toEqual({ ok: false, error: EXPIRED });
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("nor can a code that was checked for someone else", async () => {
    cookieJar.set("password_reset", "allowed-user-2");
    await expect(actions.setNewPassword(input)).resolves.toEqual({ ok: false, error: EXPIRED });
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it.each([
    ["mobile", "98123 45678", byMobile],
    ["verified email", "me@test.local", byEmail("2026-12-01")],
  ])("the right code by %s allows one change", async (_label, identifier, profile) => {
    lookup = profile;
    expect(await actions.verifyResetOtp({ identifier, token: "123456" })).toEqual({ ok: true });
    await expect(actions.setNewPassword(input)).rejects.toThrow(/^REDIRECT \/auth\?tab=login$/);
    expect(auth.updateUser).toHaveBeenCalledWith({ password: "newpass123" });
    expect(cookieJar.size).toBe(0);
  });

  it("a wrong email code allows nothing", async () => {
    lookup = byEmail("2026-12-01");
    auth.verifyOtp.mockResolvedValueOnce({ error: { message: "nope" } });
    expect((await actions.verifyResetOtp({ identifier: "me@test.local", token: "000000" })).ok).toBe(false);
    expect(cookieJar.size).toBe(0);
  });

  it("an unverified email allows nothing, and its code is not used", async () => {
    lookup = byEmail(null);
    expect(await actions.verifyResetOtp({ identifier: "me@test.local", token: "123456" })).toEqual({
      ok: false,
      error: "That code is wrong or has expired.",
    });
    expect(auth.verifyOtp).not.toHaveBeenCalled();
    expect(cookieJar.size).toBe(0);
  });

  it("can be tried again when Supabase refuses the password", async () => {
    cookieJar.set("password_reset", "allowed-user-1");
    auth.updateUser.mockResolvedValueOnce({ error: { code: "same_password" } });
    expect((await actions.setNewPassword(input)).ok).toBe(false);
    expect(cookieJar.size).toBe(1);
  });
});
