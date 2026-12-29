"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { withCodeSignIn } from "@/lib/code-sign-in";
import { normalizeIndianMobile } from "@/lib/phone";
import {
  checkPasswordReset,
  checkPhoneCode,
  clearPhoneCode,
  hasPhoneCode,
  PASSWORD_RESET_SECONDS,
  sendPhoneCode,
  signPasswordReset,
  type CheckResult,
  type SendResult,
} from "@/lib/phone-codes";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerClient } from "@/lib/supabase/server";
import { verifyCaptcha } from "@/lib/turnstile";

export type ActionResult = { ok: true } | { ok: false; error: string };

const MIN_PASSWORD = 8;

const MSG = {
  invalidPhone: "Enter a valid 10-digit Indian mobile number.",
  invalidEmail: "Enter a valid email address.",
  mobileTaken: "This mobile number is already registered. Please log in instead.",
  emailTaken: "This email is already registered. Please log in instead.",
  badCode: "That code is wrong or has expired.",
  badCredentials: "Incorrect email/mobile or password.",
  noAccount: "No account found for this email.",
  emailNotVerified: "This email isn't verified. Use your mobile number to reset.",
  noAccountMobile: "No account found for this mobile number.",
  phoneLocked: "Too many wrong codes. Please try again tomorrow.",
  phoneCooldown: "A code was sent less than a minute ago. Please wait and try again.",
  phoneLimit: "Too many codes for this number today. Please try again tomorrow.",
  phoneSendFailed: "We couldn't send the WhatsApp code. Please try again in a minute.",
  nameRequired: "Enter your full name.",
  passwordShort: "At least 8 characters",
  passwordMismatch: "Passwords do not match",
  samePassword: "Choose a password different from your old one.",
  signupExpired: "Your registration has expired. Please register again.",
  signInAgain: "Your account is ready, but we couldn't log you in. Please log in.",
  resetExpired: "Your reset session has expired. Please start again.",
  rateLimited: "Too many attempts. Please wait a minute and try again.",
  captcha: "We couldn't check that you're human. Please try again.",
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

/**
 * The profile (if any) for an email, read with the service role. Callers must
 * check `error` and stop: a failed lookup must never look like "no account"
 * (that would let a duplicate through or mislead a reset).
 */
async function profileByEmail(email: string) {
  return createAdminClient()
    .from("profiles")
    .select("id, signup_completed_at, email_verified_at")
    .eq("email", email)
    .maybeSingle();
}

// ---------------------------------------------------------------------------
// Sign-up: one page (details, mobile, WhatsApp code)
// ---------------------------------------------------------------------------

/**
 * Checks the mobile and the email are free. `staleUserId` is an unfinished
 * account from the old two-code sign-up that still holds the email (it has no
 * data); `completeSignup` deletes it. A failed lookup is an error, never "free".
 */
async function signupAvailability(
  phone: string,
  email: string,
): Promise<{ ok: true; staleUserId: string | null } | { ok: false; error: string }> {
  const { data: phoneOwner, error: phoneError } = await createAdminClient()
    .from("profiles")
    .select("id")
    .eq("phone", phone)
    .maybeSingle();
  if (phoneError) return fail(MSG.generic);
  if (phoneOwner) return fail(MSG.mobileTaken);

  const { data: existing, error: emailError } = await profileByEmail(email);
  if (emailError) return fail(MSG.generic);
  if (existing?.signup_completed_at) return fail(MSG.emailTaken);
  return { ok: true, staleUserId: existing?.id ?? null };
}

/**
 * Signs the user in with a one-time token made for the account's email (no
 * email is sent). Used after the WhatsApp code proves the mobile, for reset
 * by mobile and for the end of sign-up. The email may not be proven yet, so
 * the sign-in needs `withCodeSignIn`.
 */
async function signInWithMagicLink(userId: string, email: string): Promise<boolean> {
  const { data: link, error: linkError } = await createAdminClient().auth.admin.generateLink({
    type: "magiclink",
    email,
  });
  if (linkError || !link.properties?.hashed_token) return false;

  const supabase = await createServerClient();
  const tokenHash = link.properties.hashed_token;
  try {
    const { error } = await withCodeSignIn(userId, () =>
      supabase.auth.verifyOtp({ token_hash: tokenHash, type: "magiclink" }),
    );
    return !error;
  } catch (e) {
    console.error(e);
    return false;
  }
}

/**
 * Send Verification. Stores nothing: no account, cookie or email. Checks the
 * CAPTCHA first, so a script cannot send codes. Refuses a registered mobile or
 * an email on a finished account, then sends the 4-digit WhatsApp code. If
 * WhatsApp fails the user still goes on to the code step (`whatsappSent:
 * false`) and can resend. A code still in its 60 s wait counts as sent.
 */
export async function startSignup(input: {
  fullName: string;
  email: string;
  phone: string;
  captchaToken?: string;
}): Promise<{ ok: true; whatsappSent: boolean } | { ok: false; error: string }> {
  if (!input.fullName.trim()) return fail(MSG.nameRequired);
  const email = parseEmail(input.email);
  if (!email) return fail(MSG.invalidEmail);
  const phone = normalizeIndianMobile(input.phone);
  if (!phone) return fail(MSG.invalidPhone);
  if (!(await verifyCaptcha(input.captchaToken))) return fail(MSG.captcha);

  const free = await signupAvailability(phone, email);
  if (!free.ok) return free;

  let whatsapp: SendResult;
  try {
    whatsapp = await sendPhoneCode(phone);
  } catch (e) {
    console.error(e);
    whatsapp = "failed";
  }
  if (whatsapp === "limit") return fail(MSG.phoneLimit);
  return { ok: true, whatsappSent: whatsapp === "sent" || whatsapp === "cooldown" };
}

/** "Resend Code" on the sign-up page. Needs an earlier code for the mobile. */
export async function resendPhoneCode(input: { phone: string }): Promise<ActionResult> {
  const phone = normalizeIndianMobile(input.phone);
  if (!phone) return fail(MSG.invalidPhone);
  try {
    if (!(await hasPhoneCode(phone))) return fail(MSG.signupExpired);
    const result = await sendPhoneCode(phone);
    return result === "sent" ? { ok: true } : sendPhoneError(result);
  } catch (e) {
    console.error(e);
    return fail(MSG.generic);
  }
}

/** Checks the emailed code; on success the user is signed in. Used by reset by email. */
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

/**
 * Verify & Create Account. In this order: check the WhatsApp code (uses it
 * up); check the mobile and email are still free; delete an unfinished old
 * account holding the email; create the auth user (email marked confirmed in
 * Supabase; `profiles.email_verified_at` stays null); finish the profile;
 * clear the code; sign in; go to Discover. If creating the user or finishing
 * the profile fails, the new auth user is deleted so no half account is left.
 * If only the sign-in fails the account is kept and the user signs in.
 */
export async function completeSignup(input: {
  fullName: string;
  email: string;
  password: string;
  phone: string;
  code: string;
}): Promise<ActionResult> {
  const fullName = input.fullName.trim();
  if (!fullName) return fail(MSG.nameRequired);
  if (input.password.length < MIN_PASSWORD) return fail(MSG.passwordShort);
  const email = parseEmail(input.email);
  if (!email) return fail(MSG.invalidEmail);
  const phone = normalizeIndianMobile(input.phone);
  if (!phone) return fail(MSG.invalidPhone);

  // The code comes first: this step has no CAPTCHA, so only someone holding
  // the right code may learn whether a mobile or email is registered.
  try {
    const checked = checkResult(await checkPhoneCode(phone, input.code.trim()));
    if (!checked.ok) return checked;
  } catch (e) {
    console.error(e);
    return fail(MSG.generic);
  }

  const free = await signupAvailability(phone, email);
  if (!free.ok) return free;

  const admin = createAdminClient();
  if (free.staleUserId) {
    const { error } = await admin.auth.admin.deleteUser(free.staleUserId);
    if (error) return fail(MSG.generic);
  }

  const created = await admin.auth.admin.createUser({
    email,
    password: input.password,
    email_confirm: true,
  });
  if (created.error || !created.data.user) {
    if (created.error?.code === "email_exists") return fail(MSG.emailTaken);
    if (created.error?.code === "weak_password") return fail(MSG.passwordShort);
    return fail(MSG.generic);
  }
  const userId = created.data.user.id;

  const { error: profileError } = await admin
    .from("profiles")
    .update({ full_name: fullName, phone, signup_completed_at: new Date().toISOString() })
    .eq("id", userId);
  if (profileError) {
    await admin.auth.admin.deleteUser(userId).catch((e) => console.error(e));
    // 23505: unique_violation on profiles.phone (someone finished sign-up
    // with this mobile after the check above).
    return fail(profileError.code === "23505" ? MSG.mobileTaken : MSG.generic);
  }

  await clearPhoneCode(phone).catch((e) => console.error(e));

  if (!(await signInWithMagicLink(userId, email))) return fail(MSG.signInAgain);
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
  });
  if (error) {
    return fail(error.status === 429 ? MSG.rateLimited : MSG.badCredentials);
  }

  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (claims?.signup_complete !== true) {
    // Only an unfinished account from the old two-code sign-up gets here.
    await supabase.auth.signOut();
    return fail(MSG.badCredentials);
  }
  redirect(claims.user_role === "admin" ? "/admin" : "/");
}

// ---------------------------------------------------------------------------
// Forgot password: 0b
// ---------------------------------------------------------------------------

/** The completed account (if any) with this mobile. Callers must check `error`. */
async function profileByPhone(phone: string) {
  return createAdminClient()
    .from("profiles")
    .select("id, email, signup_completed_at")
    .eq("phone", phone)
    .maybeSingle();
}

/**
 * 0b step 1. An email gets an emailed code (only if the email is verified);
 * a mobile gets a WhatsApp code. Only for a registered account; never creates
 * a user.
 */
export async function startPasswordReset(input: {
  identifier: string;
  captchaToken?: string;
}): Promise<ActionResult> {
  if (!input.identifier.includes("@")) {
    const phone = normalizeIndianMobile(input.identifier);
    if (!phone) return fail(MSG.invalidPhone);
    if (!(await verifyCaptcha(input.captchaToken))) return fail(MSG.captcha);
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
  if (!(await verifyCaptcha(input.captchaToken))) return fail(MSG.captcha);

  const { data: existing, error: lookupError } = await profileByEmail(email);
  if (lookupError) return fail(MSG.generic);
  if (!existing?.signup_completed_at) return fail(MSG.noAccount);
  // An unproven address must not be able to take the account over.
  if (!existing.email_verified_at) return fail(MSG.emailNotVerified);

  const supabase = await createServerClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false },
  });
  if (error) return sendError(error);
  return { ok: true };
}

const PASSWORD_RESET_COOKIE = "password_reset";

/** Lets `setNewPassword` run for this user, who has just passed a reset code. */
async function allowNewPassword(userId: string) {
  (await cookies()).set(PASSWORD_RESET_COOKIE, signPasswordReset(userId), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: PASSWORD_RESET_SECONDS,
  });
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
    const email = parseEmail(input.identifier);
    if (!email) return fail(MSG.invalidEmail);
    const { data: existing, error: lookupError } = await profileByEmail(email);
    if (lookupError) return fail(MSG.generic);
    // Checked here too: a code can be requested in other ways than step 1.
    // Answered like a wrong code: this step has no CAPTCHA, so it must not
    // tell a script which emails have a verified account.
    if (!existing?.email_verified_at) return fail(MSG.badCode);
    const verified = await verifyEmailOtp({ email, token: input.token });
    if (verified.ok) await allowNewPassword(existing.id);
    return verified;
  }

  const phone = normalizeIndianMobile(input.identifier);
  if (!phone) return fail(MSG.invalidPhone);
  try {
    const { data: profile, error } = await profileByPhone(phone);
    if (error) return fail(MSG.generic);
    if (!profile?.signup_completed_at) return fail(MSG.noAccountMobile);

    const checked = checkResult(await checkPhoneCode(phone, input.token.trim()));
    if (!checked.ok) return checked;

    if (!(await signInWithMagicLink(profile.id, profile.email))) return fail(MSG.generic);
    await allowNewPassword(profile.id);
    return { ok: true };
  } catch (e) {
    console.error(e);
    return fail(MSG.generic);
  }
}

/**
 * 0b step 3. Sets the new password, signs out and returns to sign-in. A
 * signed-in session is not enough: the same user must have just passed a code
 * in step 2.
 */
export async function setNewPassword(input: {
  password: string;
  confirm: string;
}): Promise<ActionResult> {
  if (input.password.length < MIN_PASSWORD) return fail(MSG.passwordShort);
  if (input.password !== input.confirm) return fail(MSG.passwordMismatch);

  const supabase = await createServerClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims.sub;
  const cookieStore = await cookies();
  if (!userId || !checkPasswordReset(userId, cookieStore.get(PASSWORD_RESET_COOKIE)?.value)) {
    return fail(MSG.resetExpired);
  }

  const { error } = await supabase.auth.updateUser({ password: input.password });
  if (error) {
    if (error.code === "same_password") return fail(MSG.samePassword);
    if (error.code === "weak_password") return fail(MSG.passwordShort);
    return fail(MSG.generic);
  }

  cookieStore.delete(PASSWORD_RESET_COOKIE);
  await supabase.auth.signOut();
  redirect("/auth?tab=login");
}

export async function signOut(): Promise<void> {
  const supabase = await createServerClient();
  await supabase.auth.signOut();
  redirect("/auth?tab=login");
}
