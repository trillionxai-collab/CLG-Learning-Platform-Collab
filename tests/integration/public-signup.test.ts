import { createClient } from "@supabase/supabase-js";
import { afterAll, describe, expect, it } from "vitest";
import { adminClient, assertLocalSupabase, createTestUser, deleteUsersByEmail, uniqueEmail } from "../helpers/db";

/**
 * Accounts are created only by the server (after the WhatsApp code), so
 * Supabase's own public email sign-up must be off. Needs `supabase start` with
 * `[auth.email] enable_signup = false` (restart the stack after changing
 * config.toml) and .env.local, like the e2e tests.
 */

process.loadEnvFile(".env.local");
assertLocalSupabase(process.env.NEXT_PUBLIC_SUPABASE_URL);

const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const emails: string[] = [];

afterAll(async () => {
  await deleteUsersByEmail(emails);
});

describe("public email sign-up is off", () => {
  it("a stranger cannot create an account straight through Supabase", async () => {
    const email = uniqueEmail("direct");
    emails.push(email);
    const { error } = await anon.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
    expect(error).not.toBeNull();
    const { data } = await adminClient().from("profiles").select("id").eq("email", email).maybeSingle();
    expect(data).toBeNull();
  });

  it("an existing user can still get a code", async () => {
    const user = await createTestUser();
    emails.push(user.email);
    const { error } = await anon.auth.signInWithOtp({ email: user.email, options: { shouldCreateUser: false } });
    expect(error).toBeNull();
  });

  it("the server can still create an account", async () => {
    const email = uniqueEmail("server");
    emails.push(email);
    const { data, error } = await adminClient().auth.admin.createUser({
      email,
      password: "password123",
      email_confirm: true,
    });
    expect(error).toBeNull();
    expect(data.user?.email).toBe(email);
  });
});
