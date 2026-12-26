import { createClient } from "@supabase/supabase-js";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { adminClient, assertLocalSupabase, createTestUser, deleteUsersByEmail, uniqueEmail } from "../helpers/db";
import { countMail, waitForCode, waitForMail } from "../helpers/mail";

/**
 * What lost-email recovery relies on in Supabase itself: the server-side email
 * change wins over a half-finished normal one. Also pins who gets the "email
 * changed" notice.
 * Needs `supabase start` (restarted after changing config.toml) and
 * .env.local, like the e2e tests.
 */

process.loadEnvFile(".env.local");
assertLocalSupabase(process.env.NEXT_PUBLIC_SUPABASE_URL);

const client = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
const emails: string[] = [];

afterEach(() => vi.unstubAllEnvs());
afterAll(async () => {
  await deleteUsersByEmail(emails);
});

/** A signed-in user who has asked for a normal change and been mailed both codes. */
async function halfChanged() {
  const user = await createTestUser();
  const pending = uniqueEmail("pending");
  emails.push(user.email, pending);
  const session = client();
  await session.auth.signInWithPassword({ email: user.email, password: user.password });
  const before = await countMail(user.email);
  const { error } = await session.auth.updateUser({ email: pending });
  expect(error).toBeNull();
  const codes = [
    { email: user.email, token: await waitForCode(user.email, before) },
    { email: pending, token: await waitForCode(pending) },
  ];
  return { user, pending, codes };
}

const useCodes = async (codes: { email: string; token: string }[]) => {
  for (const code of codes) await client().auth.verifyOtp({ ...code, type: "email_change" });
};
const emailOf = async (id: string) => (await adminClient().auth.admin.getUserById(id)).data.user?.email;
const recover = (id: string, email: string) =>
  adminClient().auth.admin.updateUserById(id, { email, email_confirm: true });

describe("a server-side email change", () => {
  it("control: without it, the mailed codes do finish the normal change", async () => {
    const { user, pending, codes } = await halfChanged();
    await useCodes(codes);
    expect(await emailOf(user.id)).toBe(pending);
  });

  it("cannot be undone afterwards by the codes of a half-finished change", async () => {
    const { user, codes } = await halfChanged();
    const next = uniqueEmail("recovered");
    emails.push(next);
    expect((await recover(user.id, next)).error).toBeNull();
    await useCodes(codes);
    expect(await emailOf(user.id)).toBe(next);
  });

  it("signs in with the new address and keeps profiles.email in step", async () => {
    const user = await createTestUser();
    const next = uniqueEmail("recovered");
    emails.push(user.email, next);
    await recover(user.id, next);
    const { error } = await client().auth.signInWithPassword({ email: next, password: user.password });
    expect(error).toBeNull();
    const { data } = await adminClient().from("profiles").select("email").eq("id", user.id).single();
    expect(data?.email).toBe(next);
  });

  // Supabase sends its "email changed" notice for a user's own change only, so
  // after a server-side one the app sends it. If Supabase starts to, this
  // counts two.
  it("tells the old address once, from the app, without naming the new one", async () => {
    vi.stubEnv("SMTP_HOST", "127.0.0.1");
    vi.stubEnv("SMTP_PORT", "54325");
    vi.stubEnv("SMTP_USER", "");
    vi.stubEnv("SMTP_PASSWORD", "");
    const { sendEmailChangedNotice } = await import("@/lib/mail");
    const user = await createTestUser();
    const next = uniqueEmail("quiet");
    emails.push(user.email, next);
    await recover(user.id, next);
    await sendEmailChangedNotice(user.email);
    const mail = await waitForMail(user.email, "Your Cannalogic email address was changed");
    expect(mail).toContain("If you didn't make this change");
    expect(mail).not.toContain(next);
    await new Promise((r) => setTimeout(r, 3000));
    expect(await countMail(user.email)).toBe(1);
  }, 15_000);
});

describe("a normal email change", () => {
  it("tells the old address, without naming the new one", async () => {
    const { user, pending, codes } = await halfChanged();
    await useCodes(codes);
    const mail = await waitForMail(user.email, "Your Cannalogic email address was changed");
    expect(mail).toContain("If you didn't make this change");
    expect(mail).not.toContain(pending);
  }, 15_000);
});
