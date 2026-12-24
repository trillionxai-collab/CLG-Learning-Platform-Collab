import { createClient } from "@supabase/supabase-js";

/**
 * Tests create and delete users, purchases and courses with the service role,
 * so they must never reach a hosted project. Throws unless the URL is the
 * local stack (localhost / 127.0.0.1).
 */
export function assertLocalSupabase(url: string | undefined): void {
  const host = url ? new URL(url).hostname : "";
  if (host !== "127.0.0.1" && host !== "localhost") {
    throw new Error(
      `Tests only run against the local Supabase stack, but NEXT_PUBLIC_SUPABASE_URL is ${url ?? "unset"}. Point .env.local at http://127.0.0.1:54321.`,
    );
  }
}

/**
 * Service-role client for e2e setup, checks and cleanup. Reads the local
 * Supabase URL and key from .env.local (loaded by playwright.config.ts).
 */
export function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local");
  assertLocalSupabase(url);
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
 * and `signup_completed_at`, like a finished sign-up; `emailVerified`
 * (default true) then also sets `email_verified_at`.
 */
export async function createTestUser(opts: {
  password?: string;
  complete?: boolean;
  emailVerified?: boolean;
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
      .update({
        full_name: "E2E User",
        phone,
        signup_completed_at: new Date().toISOString(),
        email_verified_at: opts.emailVerified === false ? null : new Date().toISOString(),
      })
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

/**
 * Gives a user platform access with a paid purchase. Pair it with
 * `revokeAccess` in cleanup: `purchases.user_id` is `on delete restrict`, so
 * the purchase must be deleted before the user.
 */
export async function grantAccess(userId: string): Promise<void> {
  const stamp = `${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  const { error } = await adminClient().from("purchases").insert({
    user_id: userId,
    razorpay_order_id: `order_test_${stamp}`,
    razorpay_payment_id: `pay_test_${stamp}`,
    amount_paise: 19900,
    status: "paid",
    paid_at: new Date().toISOString(),
  });
  if (error) throw error;
}

/** Removes the user's purchases so the user itself can be deleted. */
export async function revokeAccess(userId: string): Promise<void> {
  const { error } = await adminClient().from("purchases").delete().eq("user_id", userId);
  if (error) throw error;
}
