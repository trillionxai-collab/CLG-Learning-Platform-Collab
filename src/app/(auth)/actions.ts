"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { normalizeIndianMobile } from "@/lib/phone";
import {
  checkPhoneCode,
  clearPhoneCode,
  hasPhoneCode,
  isPhoneVerified,
  sendPhoneCode,
  type CheckResult,
  type SendResult,
} from "@/lib/phone-codes";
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
  noAccountMobile: "No account found for this mobile number.",
  phoneNotVerified: "Verify your mobile number first.",
  phoneLocked: "Too many wrong codes. Please try again tomorrow.",
  phoneCooldown: "A code was sent less than a minute ago. Please wait and try again.",
  phoneLimit: "Too many codes for this number today. Please try again tomorrow.",
  phoneSendFailed: "We couldn't send the WhatsApp code. Please try again in a minute.",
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

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

function parseEmail(input: string): string | null {
  const email = input.trim().toLowerCase();
  return z.email().safeParse(email).success ? email : null;
}

/** Maps Supabase Auth errors we expect from sending a code. */
function sendError(error: { code?: string; status?: number }) {
  if (error.code?.startsWith("over_") || error.status === 429) return fail(MSG.rateLimited);
  return fail(MSG.generic);
}

/** Maps a failed WhatsApp send to the message for the user. */
function sendPhoneError(result: Exclude<SendResult, "sent">) {
  if (result === "cooldown") return fail(MSG.phoneCooldown);
  if (result === "limit") return fail(MSG.phoneLimit);
  return fail(MSG.phoneSendFailed);
}

/** Maps a WhatsApp code check to an ActionResult. */
function checkResult(result: CheckResult): ActionResult {
  if (result === "ok") return { ok: true };
  return fail(result === "locked" ? MSG.phoneLocked : MSG.badCode);
}

/** The mobile saved by 0a, or null when the cookie is missing or bad. */
async function signupPhone(): Promise<string | null> {
  const cookieStore = await cookies();
  return normalizeIndianMobile(cookieStore.get(SIGNUP_PHONE_COOKIE)?.value ?? "");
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
 * before any code is sent. Otherwise remembers the mobile for 0c/0d, emails a
 * 6-digit code (creating the auth user if needed), then sends a 4-digit code
 * on WhatsApp. The WhatsApp code goes only after the email code, which is
 * captcha-checked and rate-limited by Supabase. If WhatsApp fails, sign-up
 * still goes on to 0c (`whatsappSent: false`), where the code can be resent.
 */
export async function startSignup(input: {
  phone: string;
  email: string;
  captchaToken?: string;
}): Promise<{ ok: true; whatsappSent: boolean } | { ok: false; error: string }> {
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

  let whatsapp: SendResult;
  try {
    whatsapp = await sendPhoneCode(phone);
  } catch (e) {
    console.error(e);
    whatsapp = "failed";
  }
  // 'cooldown': a code went out under a minute ago and still works.
  return { ok: true, whatsappSent: whatsapp === "sent" || whatsapp === "cooldown" };
}

/** 0c "Resend Code" for WhatsApp, to the mobile from 0a. */
export async function resendPhoneCode(): Promise<ActionResult> {
  const phone = await signupPhone();
  if (!phone) return fail(MSG.signupExpired);
  try {
    if (!(await hasPhoneCode(phone))) return fail(MSG.signupExpired);
    const result = await sendPhoneCode(phone);
    return result === "sent" ? { ok: true } : sendPhoneError(result);
  } catch (e) {
    console.error(e);
    return fail(MSG.generic);
  }
}

/** 0c. Checks the WhatsApp code for the mobile from 0a. */
export async function verifyPhoneOtp(input: { code: string }): Promise<ActionResult> {
  const phone = await signupPhone();
  if (!phone) return fail(MSG.signupExpired);
  try {
    return checkResult(await checkPhoneCode(phone, input.code.trim()));
  } catch (e) {
    console.error(e);
    return fail(MSG.generic);
  }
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
 * 0d. Requires the mobile from the `signup_phone` cookie to have been verified
 * on 0c. Sets the password, then (service role) the name, the mobile and
 * `signup_completed_at`. Refreshes the session so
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

  try {
    if (!(await isPhoneVerified(phone))) return fail(MSG.phoneNotVerified);
  } catch (e) {
    console.error(e);
    return fail(MSG.generic);
  }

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
  // The verification has been used. If this fails it lapses after 30 minutes.
  await clearPhoneCode(phone).catch((e) => console.error(e));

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

/** The completed account (if any) with this mobile. Callers must check `error`. */
async function profileByPhone(phone: string) {
  return createAdminClient()
    .from("profiles")
    .select("email, signup_completed_at")
    .eq("phone", phone)
    .maybeSingle();
}

/**
 * 0b step 1. An email gets an emailed code; a mobile gets a WhatsApp code.
 * Only for a registered account; never creates a user.
 */
export async function startPasswordReset(input: {
  identifier: string;
  captchaToken?: string;
}): Promise<ActionResult> {
  if (!input.identifier.includes("@")) {
    const phone = normalizeIndianMobile(input.identifier);
    if (!phone) return fail(MSG.invalidPhone);
    try {
      const { data, error } = await profileByPhone(phone);
      if (error) return fail(MSG.generic);
      if (!data?.signup_completed_at) return fail(MSG.noAccountMobile);
      const result = await sendPhoneCode(phone);
      return result === "sent" ? { ok: true } : sendPhoneError(result);
    } catch (e) {
      console.error(e);
      return fail(MSG.generic);
    }
  }

  const email = parseEmail(input.identifier);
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

/**
 * 0b step 2. Checks the code; on success the user is signed in. For a mobile,
 * the WhatsApp code is checked here, then the server makes a one-time sign-in
 * token for the account's email (no email is sent) and uses it at once.
 */
export async function verifyResetOtp(input: {
  identifier: string;
  token: string;
}): Promise<ActionResult> {
  if (input.identifier.includes("@")) {
    return verifyEmailOtp({ email: input.identifier, token: input.token });
  }

  const phone = normalizeIndianMobile(input.identifier);
  if (!phone) return fail(MSG.invalidPhone);
  try {
    const { data: profile, error } = await profileByPhone(phone);
    if (error) return fail(MSG.generic);
    if (!profile?.signup_completed_at) return fail(MSG.noAccountMobile);

    const checked = checkResult(await checkPhoneCode(phone, input.token.trim()));
    if (!checked.ok) return checked;

    const { data: link, error: linkError } = await createAdminClient().auth.admin.generateLink({
      type: "magiclink",
      email: profile.email,
    });
    if (linkError || !link.properties?.hashed_token) return fail(MSG.generic);

    const supabase = await createServerClient();
    const { error: signInError } = await supabase.auth.verifyOtp({
      token_hash: link.properties.hashed_token,
      type: "magiclink",
    });
    return signInError ? fail(MSG.generic) : { ok: true };
  } catch (e) {
    console.error(e);
    return fail(MSG.generic);
  }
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
