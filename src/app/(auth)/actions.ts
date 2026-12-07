"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { normalizeIndianMobile } from "@/lib/phone";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerClient } from "@/lib/supabase/server";

export type ActionResult = { ok: true } | { ok: false; error: string };

const SIGNUP_PHONE_COOKIE = "signup_phone";
const SIGNUP_PHONE_MAX_AGE = 30 * 60; // seconds

const MIN_PASSWORD = 8;

const MSG = {
  invalidPhone: "Enter a valid 10-digit Indian mobile number.",
  invalidEmail: "Enter a valid email address.",
  mobileTaken: "This mobile number is already registered. Sign in instead.",
  emailTaken: "This email is already registered. Sign in instead.",
  badCode: "That code is wrong or has expired.",
  badCredentials: "Incorrect email/mobile or password.",
  noAccount: "No account found for this email.",
  nameRequired: "Enter your full name.",
  passwordShort: "At least 8 characters",
  passwordMismatch: "Passwords do not match",
  samePassword: "Choose a password different from your old one.",
  signupExpired: "Your sign-up session has expired. Please sign up again.",
  signInAgain: "Your account is ready, but we couldn't sign you in. Please sign in.",
  resetExpired: "Your reset session has expired. Please start again.",
  rateLimited: "Too many attempts. Please wait a minute and try again.",
  generic: "Something went wrong. Please try again.",
} as const;

const fail = (error: string): ActionResult => ({ ok: false, error });

function parseEmail(input: string): string | null {
  const email = input.trim().toLowerCase();
  return z.email().safeParse(email).success ? email : null;
}

/** Maps Supabase Auth errors we expect from sending a code. */
function sendError(error: { code?: string; status?: number }): ActionResult {
  if (error.code?.startsWith("over_") || error.status === 429) return fail(MSG.rateLimited);
  return fail(MSG.generic);
}

/**
 * The profile (if any) for an email, read with the service role. Callers must
 * check `error` and stop: a failed lookup must never look like "no account"
 * (that would let a duplicate through or mislead a reset).
 */
async function profileByEmail(email: string) {
  return createAdminClient()
    .from("profiles")
    .select("id, signup_completed_at")
    .eq("email", email)
    .maybeSingle();
}

// ---------------------------------------------------------------------------
// Sign-up: 0a → 0c → 0d
// ---------------------------------------------------------------------------

/**
 * 0a. Refuses a registered mobile, or an email whose sign-up was completed,
 * before any email is sent. Otherwise remembers the mobile for 0d and emails
 * a 6-digit code (creating the auth user if needed).
 */
export async function startSignup(input: {
  phone: string;
  email: string;
  captchaToken?: string;
}): Promise<ActionResult> {
  const phone = normalizeIndianMobile(input.phone);
  if (!phone) return fail(MSG.invalidPhone);
  const email = parseEmail(input.email);
  if (!email) return fail(MSG.invalidEmail);

  const admin = createAdminClient();
  const { data: phoneOwner, error: phoneError } = await admin
    .from("profiles")
    .select("id")
    .eq("phone", phone)
    .maybeSingle();
  if (phoneError) return fail(MSG.generic);
  if (phoneOwner) return fail(MSG.mobileTaken);

  const { data: existing, error: emailError } = await profileByEmail(email);
  if (emailError) return fail(MSG.generic);
  if (existing?.signup_completed_at) return fail(MSG.emailTaken);

  const cookieStore = await cookies();
  cookieStore.set(SIGNUP_PHONE_COOKIE, phone, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SIGNUP_PHONE_MAX_AGE,
  });

  const supabase = await createServerClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { captchaToken: input.captchaToken },
  });
  if (error) return sendError(error);
  return { ok: true };
}

/** 0c. Checks the emailed code; on success the user is signed in (incomplete). */
export async function verifyEmailOtp(input: {
  email: string;
  token: string;
}): Promise<ActionResult> {
  const email = parseEmail(input.email);
  if (!email) return fail(MSG.invalidEmail);

  const supabase = await createServerClient();
  const { error } = await supabase.auth.verifyOtp({
    email,
    token: input.token.trim(),
    type: "email",
  });
  if (error) return fail(MSG.badCode);
  return { ok: true };
}

/** 0c "Resend Code". Same duplicate rule as `startSignup`. */
export async function resendCode(input: {
  email: string;
  captchaToken?: string;
}): Promise<ActionResult> {
  const email = parseEmail(input.email);
  if (!email) return fail(MSG.invalidEmail);

  const { data: existing, error: lookupError } = await profileByEmail(email);
  if (lookupError) return fail(MSG.generic);
  if (existing?.signup_completed_at) return fail(MSG.emailTaken);

  const supabase = await createServerClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { captchaToken: input.captchaToken },
  });
  if (error) return sendError(error);
  return { ok: true };
}

/**
 * 0d. Sets the password, then (service role) the name, the mobile from the
 * `signup_phone` cookie and `signup_completed_at`. Refreshes the session so
 * the token carries `signup_complete = true`, then goes to Discover.
 */
export async function completeSignup(input: {
  fullName: string;
  password: string;
}): Promise<ActionResult> {
  const fullName = input.fullName.trim();
  if (!fullName) return fail(MSG.nameRequired);
  if (input.password.length < MIN_PASSWORD) return fail(MSG.passwordShort);

  const cookieStore = await cookies();
  const phone = normalizeIndianMobile(cookieStore.get(SIGNUP_PHONE_COOKIE)?.value ?? "");
  if (!phone) return fail(MSG.signupExpired);

  const supabase = await createServerClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims.sub;
  if (!userId) return fail(MSG.signupExpired);
  if (data.claims.signup_complete === true) redirect("/");

  const { error: passwordError } = await supabase.auth.updateUser({
    password: input.password,
  });
  if (passwordError) {
    return fail(passwordError.code === "weak_password" ? MSG.passwordShort : MSG.generic);
  }

  const { error: profileError } = await createAdminClient()
    .from("profiles")
    .update({
      full_name: fullName,
      phone,
      signup_completed_at: new Date().toISOString(),
    })
    .eq("id", userId);
  if (profileError) {
    // 23505: unique_violation on profiles.phone (someone finished sign-up
    // with this mobile after 0a was checked).
    return fail(profileError.code === "23505" ? MSG.mobileTaken : MSG.generic);
  }

  cookieStore.delete(SIGNUP_PHONE_COOKIE);

  // The new token carries signup_complete = true. If the refresh fails the
  // old token would keep sending them back to 0d, so sign out locally and
  // ask them to sign in (the account is complete; the password is set).
  const { error: refreshError } = await supabase.auth.refreshSession();
  if (refreshError) {
    await supabase.auth.signOut({ scope: "local" });
    return fail(MSG.signInAgain);
  }
  redirect("/");
}

// ---------------------------------------------------------------------------
// Sign-in
// ---------------------------------------------------------------------------

/**
 * 0a sign-in with an email or an Indian mobile. A mobile is looked up to its
 * email with the service role. The error is the same whether or not the
 * account exists.
 */
export async function signIn(input: {
  identifier: string;
  password: string;
  captchaToken?: string;
}): Promise<ActionResult> {
  let email: string | null;
  if (input.identifier.includes("@")) {
    email = parseEmail(input.identifier);
  } else {
    const phone = normalizeIndianMobile(input.identifier);
    email = null;
    if (phone) {
      const { data, error } = await createAdminClient()
        .from("profiles")
        .select("email")
        .eq("phone", phone)
        .maybeSingle();
      if (error) return fail(MSG.generic);
      email = data?.email ?? null;
    }
  }
  if (!email) return fail(MSG.badCredentials);

  const supabase = await createServerClient();
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password: input.password,
    options: { captchaToken: input.captchaToken },
  });
  if (error) {
    return fail(error.status === 429 ? MSG.rateLimited : MSG.badCredentials);
  }

  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (claims?.signup_complete !== true) redirect("/auth/complete");
  redirect(claims.user_role === "admin" ? "/admin" : "/");
}

// ---------------------------------------------------------------------------
// Forgot password: 0b
// ---------------------------------------------------------------------------

/** 0b step 1. Emails a code to a registered account; never creates a user. */
export async function startPasswordReset(input: {
  email: string;
  captchaToken?: string;
}): Promise<ActionResult> {
  const email = parseEmail(input.email);
  if (!email) return fail(MSG.invalidEmail);

  const { data: existing, error: lookupError } = await profileByEmail(email);
  if (lookupError) return fail(MSG.generic);
  if (!existing?.signup_completed_at) return fail(MSG.noAccount);

  const supabase = await createServerClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false, captchaToken: input.captchaToken },
  });
  if (error) return sendError(error);
  return { ok: true };
}

/** 0b step 2. Checks the code; on success the user is signed in. */
export async function verifyResetOtp(input: {
  email: string;
  token: string;
}): Promise<ActionResult> {
  return verifyEmailOtp(input);
}

/** 0b step 3. Sets the new password, signs out and returns to sign-in. */
export async function setNewPassword(input: {
  password: string;
  confirm: string;
}): Promise<ActionResult> {
  if (input.password.length < MIN_PASSWORD) return fail(MSG.passwordShort);
  if (input.password !== input.confirm) return fail(MSG.passwordMismatch);

  const supabase = await createServerClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims.sub) return fail(MSG.resetExpired);

  const { error } = await supabase.auth.updateUser({ password: input.password });
  if (error) {
    if (error.code === "same_password") return fail(MSG.samePassword);
    if (error.code === "weak_password") return fail(MSG.passwordShort);
    return fail(MSG.generic);
  }

  await supabase.auth.signOut();
  redirect("/auth");
}

export async function signOut(): Promise<void> {
  const supabase = await createServerClient();
  await supabase.auth.signOut();
  redirect("/auth");
}
