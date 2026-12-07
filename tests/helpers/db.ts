import { createClient } from "@supabase/supabase-js";

/**
 * Service-role client for e2e setup, checks and cleanup. Reads the local
 * Supabase URL and key from .env.local (loaded by playwright.config.ts).
 */
export function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** A fresh address per call, so tests don't collide across runs. */
export function uniqueEmail(prefix = "e2e"): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@test.local`;
}

/** A random Indian mobile as typed (`9XXXX XXXXX`) and as stored (E.164). */
export function uniquePhone(): { typed: string; e164: string } {
  const digits = `9${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
  return { typed: `${digits.slice(0, 5)} ${digits.slice(5)}`, e164: `+91${digits}` };
}

/**
 * Creates a confirmed user with a password. `complete` also sets the phone
 * and `signup_completed_at`, like a finished sign-up.
 */
export async function createTestUser(opts: {
  password?: string;
  complete?: boolean;
} = {}): Promise<{ id: string; email: string; phone: string; password: string }> {
  const db = adminClient();
  const email = uniqueEmail("user");
  const phone = uniquePhone().e164;
  const password = opts.password ?? "password123";
  const { data, error } = await db.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error || !data.user) throw error ?? new Error("createUser failed");
  if (opts.complete !== false) {
    const { error: e } = await db
      .from("profiles")
      .update({ full_name: "E2E User", phone, signup_completed_at: new Date().toISOString() })
      .eq("id", data.user.id);
    if (e) throw e;
  }
  return { id: data.user.id, email, phone, password };
}

/** Deletes auth users (profiles cascade) by email. Missing users are ignored. */
export async function deleteUsersByEmail(emails: string[]): Promise<void> {
  if (emails.length === 0) return;
  const db = adminClient();
  const { data } = await db
    .from("profiles")
    .select("id")
    .in("email", emails.map((e) => e.toLowerCase()));
  for (const { id } of data ?? []) await db.auth.admin.deleteUser(id);
}
