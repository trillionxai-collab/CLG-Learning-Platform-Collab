import { createClient } from "@supabase/supabase-js";
import { afterAll, expect, it } from "vitest";
import { adminClient, assertLocalSupabase, createTestUser, deleteUsersByEmail } from "../helpers/db";

/**
 * "Change password" sets the new one from the server. Whoever else is signed
 * in to the account must be signed out by it. Needs `supabase start` and
 * .env.local.
 */

process.loadEnvFile(".env.local");
assertLocalSupabase(process.env.NEXT_PUBLIC_SUPABASE_URL);

const device = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
const emails: string[] = [];

afterAll(async () => {
  await deleteUsersByEmail(emails);
});

it("a password set by the server replaces the old one and ends older sessions", async () => {
  const { id, email, password } = await createTestUser();
  emails.push(email);
  const older = device();
  expect((await older.auth.signInWithPassword({ email, password })).error).toBeNull();
  expect((await older.auth.refreshSession()).error).toBeNull();

  const next = "a-new-password-1";
  expect((await adminClient().auth.admin.updateUserById(id, { password: next })).error).toBeNull();

  expect((await older.auth.refreshSession()).data.session).toBeNull();
  expect((await device().auth.signInWithPassword({ email, password })).error?.code).toBe("invalid_credentials");
  expect((await device().auth.signInWithPassword({ email, password: next })).error).toBeNull();
});
