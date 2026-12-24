import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";

export type PasswordCheck = "ok" | "wrong" | "limited";

/**
 * Checks a signed-in user's current password before a sensitive change. Signs
 * in on a throwaway client that keeps no cookies, so the learner's own session
 * is untouched, then ends only that new session. Goes through Supabase Auth,
 * so its sign-in rate limits apply.
 */
export async function checkPassword(email: string, password: string): Promise<PasswordCheck> {
  const client = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) {
    if (error.status === 429 || error.code?.startsWith("over_")) return "limited";
    return "wrong";
  }
  await client.auth.signOut({ scope: "local" });
  return "ok";
}
