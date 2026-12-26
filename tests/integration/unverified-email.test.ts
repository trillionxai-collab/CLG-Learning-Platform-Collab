import { createClient } from "@supabase/supabase-js";
import { afterAll, describe, expect, it } from "vitest";
import { assertLocalSupabase, createTestUser, deleteUsersByEmail } from "../helpers/db";
import { waitForCode, waitForMail } from "../helpers/mail";

/**
 * Sign-up does not check the email, so it can be a stranger's address. That
 * stranger can ask Supabase itself for a code, without our app; the code must
 * not open the account. Needs `supabase start` and .env.local.
 */

process.loadEnvFile(".env.local");
assertLocalSupabase(process.env.NEXT_PUBLIC_SUPABASE_URL);

const stranger = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
const emails: string[] = [];

afterAll(async () => {
  await deleteUsersByEmail(emails);
});

async function user(emailVerified: boolean) {
  const created = await createTestUser({ emailVerified });
  emails.push(created.email);
  return created;
}

/** What the emailed code (sign-in) or link (reset) holds. */
async function mailedToken(email: string, type: "email" | "recovery") {
  if (type === "email") return { email, token: await waitForCode(email), type };
  const mail = await waitForMail(email, "Reset your password");
  const token_hash = /[?&;]token=([^&"\s)]+)/.exec(mail)?.[1];
  if (!token_hash) throw new Error("No token in the reset email");
  return { token_hash, type };
}

/** Asks Supabase for a code or reset link, and uses it. */
async function useCode(email: string, type: "email" | "recovery") {
  const client = stranger();
  const asked =
    type === "email"
      ? await client.auth.signInWithOtp({ email, options: { shouldCreateUser: false } })
      : await client.auth.resetPasswordForEmail(email);
  expect(asked.error).toBeNull();
  const result = await client.auth.verifyOtp(await mailedToken(email, type));
  const { data } = await client.auth.getSession();
  return { error: result.error, opened: (result.data.session ?? data.session) !== null };
}

describe("an emailed code, used straight with Supabase", () => {
  it.each(["email", "recovery"] as const)("%s: does not open an account with an unverified email", async (type) => {
    const { email, password } = await user(false);
    const { error, opened } = await useCode(email, type);
    expect(opened).toBe(false);
    expect(error?.message).toBe("Verify your email first.");
    // The owner is not locked out.
    const owner = await stranger().auth.signInWithPassword({ email, password });
    expect(owner.error).toBeNull();
  });

  it("the owner's own session keeps refreshing while the email is unverified", async () => {
    const { email, password } = await user(false);
    const owner = stranger();
    expect((await owner.auth.signInWithPassword({ email, password })).error).toBeNull();
    const refreshed = await owner.auth.refreshSession();
    expect(refreshed.error).toBeNull();
    expect(refreshed.data.session).not.toBeNull();
  });

  it.each(["email", "recovery"] as const)("control, %s: does open an account with a verified email", async (type) => {
    const { email } = await user(true);
    const { error, opened } = await useCode(email, type);
    expect(error).toBeNull();
    expect(opened).toBe(true);
  });
});
