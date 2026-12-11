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
let results: Record<string, { data?: unknown; error?: { code?: string; message: string } | null }>;

function builder(table: string) {
  const record = (op: string, args: unknown[]) => calls.push({ table, op, args });
  const done = (op: string) => results[`${table}.${op}`] ?? { data: null, error: null };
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
};
const server = { from: (t: string) => builder(t), auth };

const storageExists = vi.fn();
const storageRemove = vi.fn();
const admin = {
  from: (t: string) => builder(t),
  storage: { from: () => ({ exists: storageExists, remove: storageRemove }) },
};

const phoneCodes = {
  sendPhoneCode: vi.fn(),
  checkPhoneCode: vi.fn(),
  clearPhoneCode: vi.fn(),
};

vi.mock("server-only", () => ({}));
vi.mock("@/lib/phone-codes", () => phoneCodes);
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
  storageExists.mockReset().mockResolvedValue({ data: true, error: null });
  storageRemove.mockReset().mockResolvedValue({ data: [], error: null });
  phoneCodes.sendPhoneCode.mockReset().mockResolvedValue("sent");
  phoneCodes.checkPhoneCode.mockReset().mockResolvedValue("ok");
  phoneCodes.clearPhoneCode.mockReset().mockResolvedValue(undefined);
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

describe("startEmailChange", () => {
  beforeEach(() => {
    auth.getClaims.mockResolvedValue({ data: { claims: { sub: USER, email: "me@test.local" } } });
    auth.updateUser.mockResolvedValue({ error: null });
  });

  it("asks Supabase to change to the normalised new address", async () => {
    const { startEmailChange } = await import("@/app/(learner)/actions");
    expect(await startEmailChange({ newEmail: "  New@Test.Local " })).toEqual({ ok: true });
    expect(auth.updateUser).toHaveBeenCalledWith({ email: "new@test.local" });
  });

  it("rejects an invalid address, the current address and one already registered", async () => {
    const { startEmailChange } = await import("@/app/(learner)/actions");
    expect((await startEmailChange({ newEmail: "nope" })).ok).toBe(false);
    expect((await startEmailChange({ newEmail: "ME@test.local" })).ok).toBe(false);
    results["profiles.maybeSingle"] = { data: { id: "someone" } };
    const taken = await startEmailChange({ newEmail: "taken@test.local" });
    expect(taken).toEqual({ ok: false, error: "This email is already registered." });
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("fails closed when the duplicate lookup errors", async () => {
    results["profiles.maybeSingle"] = { error: { message: "db down" } };
    const { startEmailChange } = await import("@/app/(learner)/actions");
    const result = await startEmailChange({ newEmail: "new@test.local" });
    expect(result.ok).toBe(false);
    expect(auth.updateUser).not.toHaveBeenCalled();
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

describe("setLessonReminders", () => {
  it("writes the boolean for the session's user", async () => {
    const { setLessonReminders } = await import("@/app/(learner)/actions");
    expect(await setLessonReminders(false)).toEqual({ ok: true });
    expect(updates()[0].args).toEqual([{ lesson_reminders: false }]);
    expect(calls).toContainEqual({ table: "profiles", op: "eq", args: ["id", USER] });
  });

  it("rejects a non-boolean", async () => {
    const { setLessonReminders } = await import("@/app/(learner)/actions");
    expect((await setLessonReminders("yes" as unknown as boolean)).ok).toBe(false);
    expect(updates()).toHaveLength(0);
  });
});

describe("startPhoneChange", () => {
  it("sends a WhatsApp code to the normalised new number", async () => {
    const { startPhoneChange } = await import("@/app/(learner)/actions");
    expect(await startPhoneChange({ phone: "098765 43210" })).toEqual({ ok: true });
    expect(phoneCodes.sendPhoneCode).toHaveBeenCalledWith("+919876543210");
  });

  it("rejects an invalid number, the learner's own and one registered to someone else", async () => {
    const { startPhoneChange } = await import("@/app/(learner)/actions");
    expect(await startPhoneChange({ phone: "12345" })).toEqual({
      ok: false,
      error: "Enter a valid 10-digit Indian mobile number.",
    });
    results["profiles.maybeSingle"] = { data: { id: USER } };
    expect(await startPhoneChange({ phone: "9876543210" })).toEqual({
      ok: false,
      error: "That is already your mobile number.",
    });
    results["profiles.maybeSingle"] = { data: { id: "someone" } };
    expect(await startPhoneChange({ phone: "9876543210" })).toEqual({
      ok: false,
      error: "This mobile number is already registered.",
    });
    expect(phoneCodes.sendPhoneCode).not.toHaveBeenCalled();
  });

  it("fails closed when the duplicate lookup errors", async () => {
    results["profiles.maybeSingle"] = { error: { message: "db down" } };
    const { startPhoneChange } = await import("@/app/(learner)/actions");
    expect((await startPhoneChange({ phone: "9876543210" })).ok).toBe(false);
    expect(phoneCodes.sendPhoneCode).not.toHaveBeenCalled();
  });

  it.each([
    ["cooldown", "A code was sent less than a minute ago. Please wait and try again."],
    ["limit", "Too many codes for this number today. Please try again tomorrow."],
    ["failed", "We couldn't send the WhatsApp code. Please try again in a minute."],
  ])("explains a %s send", async (result, error) => {
    phoneCodes.sendPhoneCode.mockResolvedValue(result);
    const { startPhoneChange } = await import("@/app/(learner)/actions");
    expect(await startPhoneChange({ phone: "9876543210" })).toEqual({ ok: false, error });
  });
});

describe("verifyPhoneChange", () => {
  it("saves the number for the session's user once the code is right", async () => {
    const { verifyPhoneChange } = await import("@/app/(learner)/actions");
    expect(await verifyPhoneChange({ phone: "98765 43210", code: " 1234 " })).toEqual({ ok: true });
    expect(phoneCodes.checkPhoneCode).toHaveBeenCalledWith("+919876543210", "1234");
    expect(updates()).toEqual([{ table: "profiles", op: "update", args: [{ phone: "+919876543210" }] }]);
    expect(calls).toContainEqual({ table: "profiles", op: "eq", args: ["id", USER] });
    expect(phoneCodes.clearPhoneCode).toHaveBeenCalledWith("+919876543210");
  });

  it.each([
    ["wrong", "That code is wrong or has expired."],
    ["expired", "That code is wrong or has expired."],
    ["locked", "Too many wrong codes. Please try again tomorrow."],
  ])("does not save on a %s code", async (result, error) => {
    phoneCodes.checkPhoneCode.mockResolvedValue(result);
    const { verifyPhoneChange } = await import("@/app/(learner)/actions");
    expect(await verifyPhoneChange({ phone: "9876543210", code: "1234" })).toEqual({ ok: false, error });
    expect(updates()).toEqual([]);
  });

  it("reports a number taken in the meantime", async () => {
    results["profiles.update"] = { error: { code: "23505", message: "duplicate key" } };
    const { verifyPhoneChange } = await import("@/app/(learner)/actions");
    expect(await verifyPhoneChange({ phone: "9876543210", code: "1234" })).toEqual({
      ok: false,
      error: "This mobile number is already registered.",
    });
  });
});
