import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Profile and saved-item actions: identity comes from the session, avatar
 * paths must be the learner's own, and email codes can only be checked for the
 * signed-in user's own addresses. Supabase and Next are faked; the actions
 * are real.
 */

const USER = "11111111-aaaa-4aaa-8aaa-111111111111";
const COURSE = "22222222-bbbb-4bbb-8bbb-222222222222";

type Call = { table: string; op: string; args: unknown[] };
let calls: Call[];
/** Result of the terminal call, keyed "table.op" (op = maybeSingle | update | insert | delete). */
type Result = { data?: unknown; error?: { code?: string; message: string } | null };
let results: Record<string, Result | Result[]>;

function builder(table: string) {
  const record = (op: string, args: unknown[]) => calls.push({ table, op, args });
  // An array answers one call at a time (first call first), then falls back to "nothing".
  const done = (op: string): Result => {
    const r = results[`${table}.${op}`];
    return (Array.isArray(r) ? r.shift() : r) ?? { data: null, error: null };
  };
  let terminal = "select";
  const b: Record<string, unknown> = {
    select: (...a: unknown[]) => (record("select", a), b),
    eq: (...a: unknown[]) => (record("eq", a), b),
    update: (...a: unknown[]) => (record("update", a), (terminal = "update"), b),
    insert: (...a: unknown[]) => (record("insert", a), (terminal = "insert"), b),
    delete: (...a: unknown[]) => (record("delete", a), (terminal = "delete"), b),
    maybeSingle: async () => done("maybeSingle"),
    then: (resolve: (v: unknown) => void) => resolve(done(terminal)),
  };
  return b;
}

const auth = {
  getUser: vi.fn(),
  getClaims: vi.fn(),
  updateUser: vi.fn(),
  verifyOtp: vi.fn(),
  signInWithOtp: vi.fn(),
  signInWithPassword: vi.fn(),
};
const server = { from: (t: string) => builder(t), auth };

const storageExists = vi.fn();
const storageRemove = vi.fn();
const updateUserById = vi.fn();
const admin = {
  auth: { admin: { updateUserById } },
  from: (t: string) => builder(t),
  storage: { from: () => ({ exists: storageExists, remove: storageRemove }) },
};

const phoneCodes = {
  sendPhoneCode: vi.fn(),
  checkPhoneCode: vi.fn(),
  clearPhoneCode: vi.fn(),
  signPhoneChange: (userId: string, phone: string) => `${phone}.signed-for-${userId}`,
  readPhoneChange: (userId: string, value: string | undefined) =>
    value?.endsWith(`.signed-for-${userId}`) ? value.split(".")[0] : null,
  signEmailRecovery: (userId: string, email: string) => `${email}|signed-for-${userId}`,
  readEmailRecovery: (userId: string, value: string | undefined) =>
    value?.endsWith(`|signed-for-${userId}`) ? value.split("|")[0] : null,
};
const checkPassword = vi.fn();
const sendEmailChangedNotice = vi.fn();
const verifyCaptcha = vi.fn();
const cookieJar = new Map<string, string>();
const cookieStore = {
  get: (name: string) => (cookieJar.has(name) ? { name, value: cookieJar.get(name)! } : undefined),
  set: vi.fn((name: string, value: string) => void cookieJar.set(name, value)),
  delete: vi.fn((name: string) => void cookieJar.delete(name)),
};

vi.mock("server-only", () => ({}));
vi.mock("@/lib/phone-codes", () => phoneCodes);
// Counts code checks made inside the window the sign-in hook allows.
const withCodeSignIn = vi.fn(async (_userId: string, run: () => Promise<unknown>) => {
  const before = auth.verifyOtp.mock.calls.length;
  const result = await run();
  checkedInside = auth.verifyOtp.mock.calls.length - before;
  return result;
});
let checkedInside = 0;
vi.mock("@/lib/code-sign-in", () => ({ withCodeSignIn }));
vi.mock("@/lib/mail", () => ({ sendEmailChangedNotice }));
vi.mock("@/lib/password-check", () => ({ checkPassword }));
vi.mock("@/lib/turnstile", () => ({ verifyCaptcha }));
vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createServerClient: async () => server }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => admin }));
vi.mock("@/lib/access", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/access")>()),
  getUserAccess: async () => ({ userId: USER, hasAccess: false }),
}));

beforeEach(() => {
  calls = [];
  results = {};
  auth.getUser.mockReset();
  auth.getClaims.mockReset();
  auth.updateUser.mockReset();
  auth.verifyOtp.mockReset();
  auth.signInWithOtp.mockReset();
  auth.signInWithPassword.mockReset().mockResolvedValue({ error: null });
  updateUserById.mockReset().mockResolvedValue({ error: null });
  storageExists.mockReset().mockResolvedValue({ data: true, error: null });
  storageRemove.mockReset().mockResolvedValue({ data: [], error: null });
  phoneCodes.sendPhoneCode.mockReset().mockResolvedValue("sent");
  phoneCodes.checkPhoneCode.mockReset().mockResolvedValue("ok");
  phoneCodes.clearPhoneCode.mockReset().mockResolvedValue(undefined);
  checkPassword.mockReset().mockResolvedValue("ok");
  verifyCaptcha.mockReset().mockResolvedValue(true);
  sendEmailChangedNotice.mockReset().mockResolvedValue(undefined);
  cookieJar.clear();
  withCodeSignIn.mockClear();
  checkedInside = 0;
});

const updates = () => calls.filter((c) => c.op === "update");

describe("setAvatar", () => {
  it.each([
    ["another user's folder", "99999999-9999-4999-8999-999999999999/a.png"],
    ["a traversal", `${USER}/../x/a.png`],
    ["a nested folder", `${USER}/sub/a.png`],
    ["a wrong extension", `${USER}/a.gif`],
    ["an empty name", `${USER}/`],
    ["encoded characters", `${USER}/%2e%2e.png`],
  ])("rejects %s without touching storage or the profile", async (_label, path) => {
    const { setAvatar } = await import("@/app/(learner)/actions");
    const result = await setAvatar({ path });
    expect(result.ok).toBe(false);
    expect(storageExists).not.toHaveBeenCalled();
    expect(updates()).toHaveLength(0);
    expect(storageRemove).not.toHaveBeenCalled();
  });

  it("rejects a path whose object does not exist", async () => {
    storageExists.mockResolvedValue({ data: false, error: null });
    const { setAvatar } = await import("@/app/(learner)/actions");
    const result = await setAvatar({ path: `${USER}/new.png` });
    expect(result.ok).toBe(false);
    expect(updates()).toHaveLength(0);
  });

  it("saves the path and deletes the previous file", async () => {
    results["profiles.maybeSingle"] = { data: { avatar_path: `${USER}/old.png` } };
    const { setAvatar } = await import("@/app/(learner)/actions");
    const result = await setAvatar({ path: `${USER}/new.png` });
    expect(result).toEqual({ ok: true });
    expect(storageExists).toHaveBeenCalledWith(`${USER}/new.png`);
    expect(updates()[0].args).toEqual([{ avatar_path: `${USER}/new.png` }]);
    expect(storageRemove).toHaveBeenCalledWith([`${USER}/old.png`]);
  });

  it("never deletes a previous path that is not the learner's own file", async () => {
    results["profiles.maybeSingle"] = { data: { avatar_path: "99999999-9999-4999-8999-999999999999/theirs.png" } };
    const { setAvatar } = await import("@/app/(learner)/actions");
    expect(await setAvatar({ path: `${USER}/new.png` })).toEqual({ ok: true });
    expect(storageRemove).not.toHaveBeenCalled();
  });

  it("does not delete the file it just saved", async () => {
    results["profiles.maybeSingle"] = { data: { avatar_path: `${USER}/same.png` } };
    const { setAvatar } = await import("@/app/(learner)/actions");
    await setAvatar({ path: `${USER}/same.png` });
    expect(storageRemove).not.toHaveBeenCalled();
  });
});

describe("updateProfile", () => {
  it("saves the trimmed name for the session's user", async () => {
    const { updateProfile } = await import("@/app/(learner)/actions");
    expect(await updateProfile({ fullName: "  Asha Rao  " })).toEqual({ ok: true });
    expect(updates()[0].args).toEqual([{ full_name: "Asha Rao" }]);
    expect(calls).toContainEqual({ table: "profiles", op: "eq", args: ["id", USER] });
  });

  it("rejects an empty or very long name", async () => {
    const { updateProfile } = await import("@/app/(learner)/actions");
    expect((await updateProfile({ fullName: "   " })).ok).toBe(false);
    expect((await updateProfile({ fullName: "x".repeat(101) })).ok).toBe(false);
    expect(updates()).toHaveLength(0);
  });
});

describe("toggleSaved", () => {
  it("needs exactly one valid id", async () => {
    const { toggleSaved } = await import("@/app/(learner)/actions");
    await expect(toggleSaved({})).rejects.toThrow();
    await expect(toggleSaved({ courseId: COURSE, lessonId: COURSE })).rejects.toThrow();
    await expect(toggleSaved({ courseId: "nope" })).rejects.toThrow();
  });

  it("saves an unsaved published course, then removes it again", async () => {
    const { toggleSaved } = await import("@/app/(learner)/actions");
    results["saved_items.maybeSingle"] = { data: null };
    results["courses.maybeSingle"] = { data: { id: COURSE } };
    expect(await toggleSaved({ courseId: COURSE })).toEqual({ saved: true });
    expect(calls.find((c) => c.op === "insert")?.args).toEqual([{ user_id: USER, course_id: COURSE }]);

    calls = [];
    results["saved_items.maybeSingle"] = { data: { id: "row-1" } };
    expect(await toggleSaved({ courseId: COURSE })).toEqual({ saved: false });
    expect(calls.some((c) => c.op === "delete")).toBe(true);
    expect(calls.some((c) => c.op === "insert")).toBe(false);
  });

  it("refuses a course that is not published", async () => {
    const { toggleSaved } = await import("@/app/(learner)/actions");
    results["saved_items.maybeSingle"] = { data: null };
    results["courses.maybeSingle"] = { data: null };
    await expect(toggleSaved({ courseId: COURSE })).rejects.toThrow(/not found/i);
    expect(calls.some((c) => c.op === "insert")).toBe(false);
  });

  it("treats a concurrent duplicate insert as saved", async () => {
    const { toggleSaved } = await import("@/app/(learner)/actions");
    results["saved_items.maybeSingle"] = { data: null };
    results["courses.maybeSingle"] = { data: { id: COURSE } };
    results["saved_items.insert"] = { error: { code: "23505", message: "duplicate" } };
    expect(await toggleSaved({ courseId: COURSE })).toEqual({ saved: true });
  });
});

const verifiedProfile = { data: { email: "me@test.local", email_verified_at: "2026-12-01T00:00:00Z" } };
const unverifiedProfile = { data: { email: "me@test.local", email_verified_at: null } };
const free = { data: null, error: null };

describe("startEmailChange", () => {
  beforeEach(() => {
    auth.getClaims.mockResolvedValue({ data: { claims: { sub: USER, email: "me@test.local" } } });
    auth.updateUser.mockResolvedValue({ error: null });
  });

  it("a verified email asks Supabase to change to the normalised new address (code flow)", async () => {
    results["profiles.maybeSingle"] = [verifiedProfile, free];
    const { startEmailChange } = await import("@/app/(learner)/actions");
    expect(await startEmailChange({ newEmail: "  New@Test.Local " })).toEqual({ ok: true });
    expect(auth.updateUser).toHaveBeenCalledWith({ email: "new@test.local" });
    expect(updateUserById).not.toHaveBeenCalled();
  });

  it("changes nothing for an unverified email: that needs a WhatsApp code", async () => {
    results["profiles.maybeSingle"] = [unverifiedProfile, free];
    const { startEmailChange } = await import("@/app/(learner)/actions");
    expect(await startEmailChange({ newEmail: "new@test.local" })).toEqual({
      ok: false,
      error: "Confirm this change with a WhatsApp code.",
    });
    expect(updateUserById).not.toHaveBeenCalled();
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("rejects an invalid address and the current address", async () => {
    results["profiles.maybeSingle"] = [verifiedProfile, free, verifiedProfile, free];
    const { startEmailChange } = await import("@/app/(learner)/actions");
    expect((await startEmailChange({ newEmail: "nope" })).ok).toBe(false);
    expect((await startEmailChange({ newEmail: "ME@test.local" })).ok).toBe(false);
    expect(auth.updateUser).not.toHaveBeenCalled();
    expect(updateUserById).not.toHaveBeenCalled();
  });

  it("knows the current address from the account, not from a session token that may be old", async () => {
    auth.getClaims.mockResolvedValue({ data: { claims: { sub: USER, email: "before@test.local" } } });
    results["profiles.maybeSingle"] = [verifiedProfile, free];
    const { startEmailChange } = await import("@/app/(learner)/actions");
    expect(await startEmailChange({ newEmail: "before@test.local" })).toEqual({ ok: true });
    expect(auth.updateUser).toHaveBeenCalledWith({ email: "before@test.local" });
  });

  it("refuses an address already on another account", async () => {
    results["profiles.maybeSingle"] = [verifiedProfile, { data: { id: "someone" } }];
    const { startEmailChange } = await import("@/app/(learner)/actions");
    const taken = await startEmailChange({ newEmail: "taken@test.local" });
    expect(taken).toEqual({ ok: false, error: "This email is already registered." });
    expect(auth.updateUser).not.toHaveBeenCalled();
    expect(updateUserById).not.toHaveBeenCalled();
  });

  it("fails closed when a lookup errors", async () => {
    results["profiles.maybeSingle"] = [verifiedProfile, { error: { message: "db down" } }];
    const { startEmailChange } = await import("@/app/(learner)/actions");
    expect((await startEmailChange({ newEmail: "new@test.local" })).ok).toBe(false);
    results["profiles.maybeSingle"] = [{ error: { message: "db down" } }];
    expect((await startEmailChange({ newEmail: "new@test.local" })).ok).toBe(false);
    expect(auth.updateUser).not.toHaveBeenCalled();
    expect(updateUserById).not.toHaveBeenCalled();
  });
});

describe("startEmailVerification", () => {
  it("sends a code to the profile email without creating a user", async () => {
    results["profiles.maybeSingle"] = { data: { email: "me@test.local", email_verified_at: null } };
    auth.signInWithOtp.mockResolvedValue({ error: null });
    const { startEmailVerification } = await import("@/app/(learner)/actions");
    expect(await startEmailVerification()).toEqual({ ok: true });
    expect(auth.signInWithOtp).toHaveBeenCalledWith({
      email: "me@test.local",
      options: { shouldCreateUser: false },
    });
  });

  it("sends nothing when the email is already verified", async () => {
    results["profiles.maybeSingle"] = { data: { email: "me@test.local", email_verified_at: "2026-12-01" } };
    const { startEmailVerification } = await import("@/app/(learner)/actions");
    expect((await startEmailVerification()).ok).toBe(false);
    expect(auth.signInWithOtp).not.toHaveBeenCalled();
  });
});

describe("verifyEmailCode", () => {
  const profile = { data: { email: "me@test.local", email_verified_at: null } };

  it("marks the profile verified only for the same user and the current email", async () => {
    results["profiles.maybeSingle"] = profile;
    auth.verifyOtp.mockResolvedValue({ data: { user: { id: USER, email: "me@test.local" } }, error: null });
    const { verifyEmailCode } = await import("@/app/(learner)/actions");
    expect(await verifyEmailCode({ token: "123456" })).toEqual({ ok: true });
    expect(auth.verifyOtp).toHaveBeenCalledWith({ email: "me@test.local", token: "123456", type: "email" });
    expect(withCodeSignIn).toHaveBeenCalledWith(USER, expect.any(Function));
    expect(checkedInside).toBe(1);
    const write = updates()[0];
    expect(write.args[0]).toMatchObject({ email_verified_at: expect.any(String) });
    // The write is limited to the row whose email is still the one that was proved.
    expect(calls.filter((c) => c.op === "eq" && c.args[0] === "email").map((c) => c.args[1])).toContain("me@test.local");
  });

  it("verifies nothing for a code that proved a different address or user", async () => {
    results["profiles.maybeSingle"] = profile;
    const { verifyEmailCode } = await import("@/app/(learner)/actions");
    auth.verifyOtp.mockResolvedValue({ data: { user: { id: USER, email: "old@test.local" } }, error: null });
    expect((await verifyEmailCode({ token: "123456" })).ok).toBe(false);
    results["profiles.maybeSingle"] = profile;
    auth.verifyOtp.mockResolvedValue({ data: { user: { id: "someone-else", email: "me@test.local" } }, error: null });
    expect((await verifyEmailCode({ token: "123456" })).ok).toBe(false);
    expect(updates()).toHaveLength(0);
  });

  it("verifies nothing when the code check can't be allowed", async () => {
    results["profiles.maybeSingle"] = profile;
    withCodeSignIn.mockRejectedValueOnce(new Error("down"));
    const { verifyEmailCode } = await import("@/app/(learner)/actions");
    expect(await verifyEmailCode({ token: "123456" })).toEqual({
      ok: false,
      error: "Something went wrong. Please try again.",
    });
    expect(updates()).toHaveLength(0);
  });

  it("verifies nothing for a wrong code or a malformed one", async () => {
    results["profiles.maybeSingle"] = profile;
    auth.verifyOtp.mockResolvedValue({ data: { user: null }, error: { message: "Token has expired or is invalid" } });
    const { verifyEmailCode } = await import("@/app/(learner)/actions");
    expect(await verifyEmailCode({ token: "123456" })).toEqual({ ok: false, error: "That code is wrong or has expired." });
    expect((await verifyEmailCode({ token: "12ab" })).ok).toBe(false);
    expect(updates()).toHaveLength(0);
  });
});

describe("verifyEmailChange", () => {
  beforeEach(() => {
    auth.getUser.mockResolvedValue({
      data: { user: { id: USER, email: "me@test.local", new_email: "new@test.local" } },
      error: null,
    });
  });

  it("only checks codes for the user's current or pending address", async () => {
    const { verifyEmailChange } = await import("@/app/(learner)/actions");
    const result = await verifyEmailChange({ email: "victim@test.local", token: "123456" });
    expect(result.ok).toBe(false);
    expect(auth.verifyOtp).not.toHaveBeenCalled();
  });

  it("rejects a malformed code before calling Supabase", async () => {
    const { verifyEmailChange } = await import("@/app/(learner)/actions");
    expect((await verifyEmailChange({ email: "me@test.local", token: "12ab" })).ok).toBe(false);
    expect(auth.verifyOtp).not.toHaveBeenCalled();
  });

  it("reports complete when nothing is pending afterwards", async () => {
    auth.verifyOtp.mockResolvedValue({ data: { user: { email: "new@test.local" } }, error: null });
    const { verifyEmailChange } = await import("@/app/(learner)/actions");
    expect(await verifyEmailChange({ email: "me@test.local", token: "123456" })).toEqual({
      ok: true,
      complete: true,
    });
    expect(auth.verifyOtp).toHaveBeenCalledWith({
      email: "me@test.local",
      token: "123456",
      type: "email_change",
    });
  });

  it("marks the new email verified when the change completes, and not before", async () => {
    auth.verifyOtp.mockResolvedValue({ data: { user: { email: "me@test.local", new_email: "new@test.local" } }, error: null });
    const { verifyEmailChange } = await import("@/app/(learner)/actions");
    await verifyEmailChange({ email: "me@test.local", token: "123456" });
    expect(updates()).toHaveLength(0);
    auth.verifyOtp.mockResolvedValue({ data: { user: { email: "new@test.local" } }, error: null });
    await verifyEmailChange({ email: "new@test.local", token: "123456" });
    expect(updates()).toHaveLength(1);
    expect(updates()[0].args[0]).toMatchObject({ email_verified_at: expect.any(String) });
  });

  it("reports incomplete while the other address still has to confirm", async () => {
    auth.verifyOtp.mockResolvedValue({
      data: { user: { email: "me@test.local", new_email: "new@test.local" } },
      error: null,
    });
    const { verifyEmailChange } = await import("@/app/(learner)/actions");
    expect(await verifyEmailChange({ email: "me@test.local", token: "123456" })).toEqual({
      ok: true,
      complete: false,
    });
  });

  it("returns the friendly message for a wrong or expired code", async () => {
    auth.verifyOtp.mockResolvedValue({ data: { user: null }, error: { message: "Token has expired or is invalid" } });
    const { verifyEmailChange } = await import("@/app/(learner)/actions");
    expect(await verifyEmailChange({ email: "new@test.local", token: "123456" })).toEqual({
      ok: false,
      error: "That code is wrong or has expired.",
    });
  });
});

describe("startPhoneChange", () => {
  beforeEach(() => {
    auth.getUser.mockResolvedValue({ data: { user: { id: USER, email: "me@test.local" } }, error: null });
  });
  const start = async (input: { phone: string; password?: string; captchaToken?: string }) => {
    const { startPhoneChange } = await import("@/app/(learner)/actions");
    return startPhoneChange({ password: "secret-pass", ...input });
  };

  it("checks the password, remembers the number for this user and sends the code", async () => {
    expect(await start({ phone: "098765 43210" })).toEqual({ ok: true });
    expect(checkPassword).toHaveBeenCalledWith("me@test.local", "secret-pass");
    expect(cookieJar.get("phone_change")).toBe(`+919876543210.signed-for-${USER}`);
    expect(phoneCodes.sendPhoneCode).toHaveBeenCalledWith("+919876543210");
  });

  it("checks the password against the account's email, not a session token that may be old", async () => {
    auth.getClaims.mockResolvedValue({ data: { claims: { sub: USER, email: "before@test.local" } } });
    await start({ phone: "9876543210" });
    expect(checkPassword).toHaveBeenCalledWith("me@test.local", "secret-pass");
  });

  it.each([
    ["wrong", "Incorrect password."],
    ["limited", "Too many attempts. Please wait a minute and try again."],
  ])("sends nothing when the password check is %s", async (result, error) => {
    checkPassword.mockResolvedValue(result);
    expect(await start({ phone: "9876543210" })).toEqual({ ok: false, error });
    expect(phoneCodes.sendPhoneCode).not.toHaveBeenCalled();
    expect(cookieJar.size).toBe(0);
  });

  it("checks no password and sends nothing when the CAPTCHA fails", async () => {
    verifyCaptcha.mockResolvedValue(false);
    expect(await start({ phone: "9876543210", captchaToken: "tok-1" })).toEqual({
      ok: false,
      error: "We couldn't check that you're human. Please try again.",
    });
    expect(verifyCaptcha).toHaveBeenCalledWith("tok-1");
    expect(calls).toEqual([]);
    expect(checkPassword).not.toHaveBeenCalled();
    expect(phoneCodes.sendPhoneCode).not.toHaveBeenCalled();
    expect(cookieJar.size).toBe(0);
  });

  it("needs a password", async () => {
    const result = await start({ phone: "9876543210", password: "" });
    expect(result.ok).toBe(false);
    expect(checkPassword).not.toHaveBeenCalled();
  });

  it("rejects an invalid number, the learner's own and one registered to someone else", async () => {
    expect(await start({ phone: "12345" })).toEqual({
      ok: false,
      error: "Enter a valid 10-digit Indian mobile number.",
    });
    results["profiles.maybeSingle"] = { data: { id: USER } };
    expect(await start({ phone: "9876543210" })).toEqual({ ok: false, error: "That is already your mobile number." });
    results["profiles.maybeSingle"] = { data: { id: "someone" } };
    expect(await start({ phone: "9876543210" })).toEqual({
      ok: false,
      error: "This mobile number is already registered.",
    });
    expect(checkPassword).not.toHaveBeenCalled();
    expect(phoneCodes.sendPhoneCode).not.toHaveBeenCalled();
  });

  it("fails closed when the duplicate lookup errors", async () => {
    results["profiles.maybeSingle"] = { error: { message: "db down" } };
    expect((await start({ phone: "9876543210" })).ok).toBe(false);
    expect(phoneCodes.sendPhoneCode).not.toHaveBeenCalled();
  });

  it.each([
    ["cooldown", "A code was sent less than a minute ago. Please wait and try again."],
    ["limit", "Too many codes for this number today. Please try again tomorrow."],
    ["failed", "We couldn't send the WhatsApp code. Please try again in a minute."],
  ])("explains a %s send", async (result, error) => {
    phoneCodes.sendPhoneCode.mockResolvedValue(result);
    expect(await start({ phone: "9876543210" })).toEqual({ ok: false, error });
  });
});

describe("verifyPhoneChange", () => {
  const verify = async (code = "1234") => {
    const { verifyPhoneChange } = await import("@/app/(learner)/actions");
    return verifyPhoneChange({ code });
  };

  it("saves the number this user started changing to once the code is right", async () => {
    cookieJar.set("phone_change", `+919876543210.signed-for-${USER}`);
    expect(await verify(" 1234 ")).toEqual({ ok: true });
    expect(phoneCodes.checkPhoneCode).toHaveBeenCalledWith("+919876543210", "1234");
    expect(updates()).toEqual([{ table: "profiles", op: "update", args: [{ phone: "+919876543210" }] }]);
    expect(calls).toContainEqual({ table: "profiles", op: "eq", args: ["id", USER] });
    expect(phoneCodes.clearPhoneCode).toHaveBeenCalledWith("+919876543210");
    expect(cookieJar.size).toBe(0);
  });

  it("checks no code without a change this user started", async () => {
    expect((await verify()).ok).toBe(false);
    cookieJar.set("phone_change", "+919876543210.signed-for-someone-else");
    expect((await verify()).ok).toBe(false);
    expect(phoneCodes.checkPhoneCode).not.toHaveBeenCalled();
  });

  it("checks no code for a number that is now registered", async () => {
    cookieJar.set("phone_change", `+919876543210.signed-for-${USER}`);
    results["profiles.maybeSingle"] = { data: { id: "someone" } };
    expect(await verify()).toEqual({ ok: false, error: "This mobile number is already registered." });
    expect(phoneCodes.checkPhoneCode).not.toHaveBeenCalled();
  });

  it.each([
    ["wrong", "That code is wrong or has expired."],
    ["expired", "That code is wrong or has expired."],
    ["locked", "Too many wrong codes. Please try again tomorrow."],
  ])("does not save on a %s code", async (result, error) => {
    cookieJar.set("phone_change", `+919876543210.signed-for-${USER}`);
    phoneCodes.checkPhoneCode.mockResolvedValue(result);
    expect(await verify()).toEqual({ ok: false, error });
    expect(updates()).toEqual([]);
  });

  it("reports a number taken in the meantime", async () => {
    cookieJar.set("phone_change", `+919876543210.signed-for-${USER}`);
    results["profiles.update"] = { error: { code: "23505", message: "duplicate key" } };
    expect(await verify()).toEqual({ ok: false, error: "This mobile number is already registered." });
  });
});

describe("email recovery", () => {
  const PHONE = "+919812345678";
  const own = { data: { email: "me@test.local", email_verified_at: "2026-12-01", phone: PHONE } };
  const free = { data: null };
  const EXPIRED = "Your email change has expired. Please start again.";

  describe("startEmailRecovery", () => {
    const start = async (input: { newEmail?: string } = {}) => {
      const { startEmailRecovery } = await import("@/app/(learner)/actions");
      return startEmailRecovery({ newEmail: "  New@Test.Local ", ...input });
    };
    const nothingSent = () => {
      expect(phoneCodes.sendPhoneCode).not.toHaveBeenCalled();
      expect(cookieJar.size).toBe(0);
    };

    it.each([
      ["a verified", own],
      ["an unverified", { data: { ...own.data, email_verified_at: null } }],
    ])("sends a code to the mobile on the account, with no password, for %s email", async (_label, row) => {
      results["profiles.maybeSingle"] = [row, free];
      expect(await start()).toEqual({ ok: true });
      expect(checkPassword).not.toHaveBeenCalled();
      expect(cookieJar.get("email_recovery")).toBe(`new@test.local|signed-for-${USER}`);
      expect(phoneCodes.sendPhoneCode).toHaveBeenCalledWith(PHONE);
      expect(updates()).toEqual([]);
      expect(updateUserById).not.toHaveBeenCalled();
    });

    it.each([
      ["an invalid address", { newEmail: "nope" }, [own, free], "Enter a valid email address."],
      ["the current address", { newEmail: "ME@test.local" }, [own, free], "That is already your email address."],
      ["a taken address", {}, [own, { data: { id: "someone" } }], "This email is already registered."],
      ["no mobile", {}, [{ data: { ...own.data, phone: null } }, free], "Add a mobile number to your account first."],
    ])("sends nothing for %s", async (_label, input, rows, error) => {
      results["profiles.maybeSingle"] = [...rows];
      expect(await start(input)).toEqual({ ok: false, error });
      nothingSent();
    });

    it("fails closed when a lookup errors", async () => {
      for (const rows of [[{ error: { message: "db down" } }], [own, { error: { message: "db down" } }]]) {
        results["profiles.maybeSingle"] = [...rows];
        expect((await start()).ok).toBe(false);
      }
      nothingSent();
    });

    it("explains a send that did not go", async () => {
      results["profiles.maybeSingle"] = [own, free];
      phoneCodes.sendPhoneCode.mockResolvedValue("cooldown");
      expect(await start()).toEqual({
        ok: false,
        error: "A code was sent less than a minute ago. Please wait and try again.",
      });
    });
  });

  describe("verifyEmailRecovery", () => {
    const verify = async (code = "1234") => {
      const { verifyEmailRecovery } = await import("@/app/(learner)/actions");
      return verifyEmailRecovery({ code });
    };
    const startedHere = () => cookieJar.set("email_recovery", `new@test.local|signed-for-${USER}`);

    it("marks the email unverified first, then changes it", async () => {
      startedHere();
      results["profiles.maybeSingle"] = [own, free];
      let writesBeforeChange = 0;
      updateUserById.mockImplementation(async () => {
        writesBeforeChange = updates().length;
        return { error: null };
      });
      expect(await verify(" 1234 ")).toEqual({ ok: true });
      expect(phoneCodes.checkPhoneCode).toHaveBeenCalledWith(PHONE, "1234");
      expect(updates()).toEqual([{ table: "profiles", op: "update", args: [{ email_verified_at: null }] }]);
      expect(writesBeforeChange).toBe(1);
      expect(updateUserById).toHaveBeenCalledWith(USER, { email: "new@test.local", email_confirm: true });
      expect(phoneCodes.clearPhoneCode).toHaveBeenCalledWith(PHONE);
      expect(cookieJar.size).toBe(0);
    });

    it("tells the old, verified address once the change is done", async () => {
      startedHere();
      results["profiles.maybeSingle"] = [own, free];
      expect(await verify()).toEqual({ ok: true });
      expect(sendEmailChangedNotice.mock.calls).toEqual([["me@test.local"]]);
      expect(updateUserById.mock.invocationCallOrder[0]).toBeLessThan(
        sendEmailChangedNotice.mock.invocationCallOrder[0],
      );
    });

    it("does not write to an old address nobody verified: it may be a stranger's", async () => {
      startedHere();
      results["profiles.maybeSingle"] = [{ data: { ...own.data, email_verified_at: null } }, free];
      expect(await verify()).toEqual({ ok: true });
      expect(sendEmailChangedNotice).not.toHaveBeenCalled();
    });

    it("tells nobody when the change fails", async () => {
      startedHere();
      results["profiles.maybeSingle"] = [own, free];
      updateUserById.mockResolvedValue({ error: { message: "down" } });
      expect((await verify()).ok).toBe(false);
      expect(sendEmailChangedNotice).not.toHaveBeenCalled();
    });

    it("checks no code without a change this user started", async () => {
      expect(await verify()).toEqual({ ok: false, error: EXPIRED });
      cookieJar.set("email_recovery", "new@test.local|signed-for-someone-else");
      expect(await verify()).toEqual({ ok: false, error: EXPIRED });
      expect(phoneCodes.checkPhoneCode).not.toHaveBeenCalled();
      expect(updateUserById).not.toHaveBeenCalled();
    });

    it("checks no code for an address that has been taken since", async () => {
      startedHere();
      results["profiles.maybeSingle"] = [own, { data: { id: "someone" } }];
      expect(await verify()).toEqual({ ok: false, error: "This email is already registered." });
      expect(phoneCodes.checkPhoneCode).not.toHaveBeenCalled();
    });

    it.each([
      ["wrong", "That code is wrong or has expired."],
      ["locked", "Too many wrong codes. Please try again tomorrow."],
    ])("changes nothing on a %s code", async (result, error) => {
      startedHere();
      results["profiles.maybeSingle"] = [own, free];
      phoneCodes.checkPhoneCode.mockResolvedValue(result);
      expect(await verify()).toEqual({ ok: false, error });
      expect(updates()).toEqual([]);
      expect(updateUserById).not.toHaveBeenCalled();
    });

    it("leaves the email alone when it cannot be marked unverified", async () => {
      startedHere();
      results["profiles.maybeSingle"] = [own, free];
      results["profiles.update"] = { error: { message: "db down" } };
      expect((await verify()).ok).toBe(false);
      expect(updateUserById).not.toHaveBeenCalled();
    });

    it("puts the verified mark back when the change fails", async () => {
      startedHere();
      results["profiles.maybeSingle"] = [own, free];
      updateUserById.mockResolvedValue({ error: { code: "email_exists", message: "taken" } });
      expect(await verify()).toEqual({ ok: false, error: "This email is already registered." });
      expect(updates().map((c) => c.args[0])).toEqual([
        { email_verified_at: null },
        { email_verified_at: "2026-12-01" },
      ]);
    });
  });
});

describe("changePassword", () => {
  const change = async (input: { current?: string; password?: string; confirm?: string } = {}) => {
    const { changePassword } = await import("@/app/(learner)/actions");
    return changePassword({ current: "old-secret", password: "new-secret", confirm: "new-secret", ...input });
  };
  beforeEach(() => {
    results["profiles.maybeSingle"] = { data: { email: "me@test.local" } };
  });

  it("checks the current password, sets the new one and keeps this device signed in", async () => {
    expect(await change()).toEqual({ ok: true });
    expect(checkPassword).toHaveBeenCalledWith("me@test.local", "old-secret");
    expect(updateUserById).toHaveBeenCalledWith(USER, { password: "new-secret" });
    expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: "me@test.local", password: "new-secret" });
    expect(updateUserById.mock.invocationCallOrder[0]).toBeLessThan(
      auth.signInWithPassword.mock.invocationCallOrder[0],
    );
  });

  // Each input also breaks the rules after it, so the order is checked too.
  it.each([
    ["no current password", { current: "", password: "short", confirm: "x" }, "Enter your current password."],
    ["a short new one", { current: "short", password: "short", confirm: "x" }, "At least 8 characters"],
    ["two that differ", { password: "old-secret" }, "Passwords do not match"],
    [
      "the same one again",
      { password: "old-secret", confirm: "old-secret" },
      "Choose a password different from your old one.",
    ],
  ])("refuses %s before checking anything", async (_label, input, error) => {
    expect(await change(input)).toEqual({ ok: false, error });
    expect(checkPassword).not.toHaveBeenCalled();
    expect(updateUserById).not.toHaveBeenCalled();
  });

  it.each([
    ["wrong", "Incorrect password."],
    ["limited", "Too many attempts. Please wait a minute and try again."],
  ])("changes nothing when the current password is %s", async (result, error) => {
    checkPassword.mockResolvedValue(result);
    expect(await change()).toEqual({ ok: false, error });
    expect(updateUserById).not.toHaveBeenCalled();
  });

  it("fails closed when the account cannot be read", async () => {
    results["profiles.maybeSingle"] = { error: { message: "db down" } };
    expect((await change()).ok).toBe(false);
    expect(checkPassword).not.toHaveBeenCalled();
    expect(updateUserById).not.toHaveBeenCalled();
  });

  it("does not sign in again when the change was refused", async () => {
    updateUserById.mockResolvedValue({ error: { code: "weak_password", message: "weak" } });
    expect(await change()).toEqual({ ok: false, error: "At least 8 characters" });
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it("says the password was changed when only the new sign-in failed", async () => {
    auth.signInWithPassword.mockResolvedValue({ error: { message: "down" } });
    expect(await change()).toEqual({
      ok: false,
      error: "Your password was changed. Please sign in again.",
    });
  });
});
