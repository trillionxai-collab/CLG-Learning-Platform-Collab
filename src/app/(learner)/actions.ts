"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActionResult } from "@/app/(auth)/actions";
import { getUserAccess, isOwnAvatarPath } from "@/lib/access";
import { withCodeSignIn } from "@/lib/code-sign-in";
import { sendEmailChangedNotice } from "@/lib/mail";
import { normalizeIndianMobile } from "@/lib/phone";
import { checkPassword } from "@/lib/password-check";
import {
  checkPhoneCode,
  clearPhoneCode,
  readEmailRecovery,
  readPhoneChange,
  sendPhoneCode,
  signEmailRecovery,
  signPhoneChange,
  type SendResult,
} from "@/lib/phone-codes";
import { createOrder, markPurchasePaid, verifyCheckoutSignature } from "@/lib/razorpay";
import { recordProgressFor, type RecordProgressResult } from "@/lib/progress-store";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerClient } from "@/lib/supabase/server";
import { verifyCaptcha } from "@/lib/turnstile";

const RESOURCE_URL_SECONDS = 5 * 60;

/**
 * Reports where the player is. The user id and access come from the verified
 * session, never from the client; the rules live in `recordProgressFor`.
 */
export async function recordProgress(input: {
  lessonId: string;
  positionSeconds: number;
}): Promise<RecordProgressResult> {
  const viewer = await getUserAccess();
  return recordProgressFor(viewer, {
    lessonId: input.lessonId,
    positionSeconds: input.positionSeconds,
  });
}

/**
 * A 5-minute signed URL for a resource file. Resources are in a private
 * bucket, so this is the only way a learner reaches one: it needs platform
 * access, and the resource (and its course, if any) must be published.
 * `download` says whether the URL saves the file (offline download allowed)
 * or opens it in the browser.
 */
export async function getResourceUrl(resourceId: string): Promise<{ url: string; download: boolean }> {
  const { hasAccess } = await getUserAccess();
  if (!hasAccess) throw new Error("Platform access required");

  const db = createAdminClient();
  const { data: resource, error } = await db
    .from("resources")
    .select("file_path, file_name, allow_download, status, courses(status)")
    .eq("id", resourceId)
    .maybeSingle();
  if (error) throw new Error(`Could not load resource: ${error.message}`);
  if (!resource || resource.status !== "published") throw new Error("Resource not found");
  if (resource.courses && resource.courses.status !== "published") throw new Error("Resource not found");

  // With offline download allowed, the URL makes the browser save the file
  // under its own name; otherwise it opens in the browser's viewer.
  const download = resource.allow_download === true;
  const bucket = db.storage.from("resources");
  const { data, error: signError } = download
    ? await bucket.createSignedUrl(resource.file_path, RESOURCE_URL_SECONDS, { download: resource.file_name })
    : await bucket.createSignedUrl(resource.file_path, RESOURCE_URL_SECONDS);
  if (signError || !data) throw new Error("Could not open resource");
  return { url: data.signedUrl, download };
}

/**
 * Starts the platform-fee payment: a Razorpay order for the signed-in user.
 * Someone who already has access goes to My Courses instead.
 */
export async function startCheckout() {
  const { userId, hasAccess } = await getUserAccess();
  if (hasAccess) redirect("/my-courses");
  return createOrder(userId);
}

/**
 * Called by the browser after Razorpay Checkout succeeds. The order must be
 * one of this user's own; the signature is checked against OUR stored order
 * id, not the browser's. The webhook may record the same payment first, which
 * `mark_purchase_paid` treats as already done.
 */
export async function confirmCheckout(input: { orderId: string; paymentId: string; signature: string }) {
  const { userId } = await getUserAccess();
  const { orderId, paymentId, signature } = input;
  if (typeof orderId !== "string" || typeof paymentId !== "string" || typeof signature !== "string") {
    throw new Error("Invalid payment details");
  }

  const { data: purchase, error } = await createAdminClient()
    .from("purchases")
    .select("razorpay_order_id")
    .eq("user_id", userId)
    .eq("razorpay_order_id", orderId)
    .maybeSingle();
  if (error) throw new Error(`Could not load order: ${error.message}`);
  if (!purchase) throw new Error("Order not found");

  if (!verifyCheckoutSignature(purchase.razorpay_order_id, paymentId, signature)) {
    throw new Error("Payment signature mismatch");
  }
  await markPurchasePaid(purchase.razorpay_order_id, paymentId, null);
  redirect("/checkout/success");
}

// ---------------------------------------------------------------------------
// Saved, profile
// ---------------------------------------------------------------------------

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_NAME_LENGTH = 100;
const MIN_PASSWORD = 8;
const EMAIL_CODE = /^\d{6}$/;

const MSG = {
  nameRequired: "Enter your full name.",
  nameTooLong: `Name must be ${MAX_NAME_LENGTH} characters or fewer.`,
  invalidEmail: "Enter a valid email address.",
  sameEmail: "That is already your email address.",
  emailTaken: "This email is already registered.",
  alreadyVerified: "Your email is already verified.",
  badCode: "That code is wrong or has expired.",
  rateLimited: "Too many attempts. Please wait a minute and try again.",
  invalidAvatar: "That photo could not be used. Please try another.",
  invalidPhone: "Enter a valid 10-digit Indian mobile number.",
  samePhone: "That is already your mobile number.",
  phoneTaken: "This mobile number is already registered.",
  phoneLocked: "Too many wrong codes. Please try again tomorrow.",
  phoneCooldown: "A code was sent less than a minute ago. Please wait and try again.",
  phoneLimit: "Too many codes for this number today. Please try again tomorrow.",
  phoneSendFailed: "We couldn't send the WhatsApp code. Please try again in a minute.",
  phoneChangeExpired: "Your mobile change has expired. Please start again.",
  passwordRequired: "Enter your current password to change your mobile number.",
  wrongPassword: "Incorrect password.",
  captcha: "We couldn't check that you're human. Please try again.",
  currentPasswordRequired: "Enter your current password.",
  passwordShort: "At least 8 characters",
  passwordMismatch: "Passwords do not match",
  samePassword: "Choose a password different from your old one.",
  passwordChangedSignIn: "Your password was changed. Please sign in again.",
  emailNeedsPhoneCode: "Confirm this change with a WhatsApp code.",
  noPhone: "Add a mobile number to your account first.",
  emailRecoveryExpired: "Your email change has expired. Please start again.",
  generic: "Something went wrong. Please try again.",
} as const;

const fail = (error: string) => ({ ok: false as const, error });

/** The learner's whole profile surface (header initial and photo, name, email) re-renders. */
const refreshProfile = () => revalidatePath("/", "layout");

/**
 * Saves or unsaves a course or a lesson (exactly one id). The user comes from
 * the session and the write goes through RLS, so a learner can only touch
 * their own rows. Only published courses and lessons can be saved.
 */
export async function toggleSaved(input: {
  courseId?: string;
  lessonId?: string;
}): Promise<{ saved: boolean }> {
  const { userId } = await getUserAccess();
  const { courseId, lessonId } = input;
  const id = courseId ?? lessonId;
  if (!!courseId === !!lessonId || typeof id !== "string" || !UUID.test(id)) {
    throw new Error("Choose one course or lesson to save");
  }
  const column = courseId ? "course_id" : "lesson_id";

  const supabase = await createServerClient();
  const existing = await supabase
    .from("saved_items")
    .select("id")
    .eq("user_id", userId)
    .eq(column, id)
    .maybeSingle();
  if (existing.error) throw new Error(`Could not load saved item: ${existing.error.message}`);

  if (existing.data) {
    const { error } = await supabase.from("saved_items").delete().eq("id", existing.data.id);
    if (error) throw new Error(`Could not remove saved item: ${error.message}`);
    revalidatePath("/saved");
    return { saved: false };
  }

  const target = await (courseId
    ? supabase.from("courses").select("id").eq("id", id).eq("status", "published").maybeSingle()
    : supabase.from("lessons").select("id").eq("id", id).eq("status", "published").maybeSingle());
  if (target.error) throw new Error(`Could not check item: ${target.error.message}`);
  if (!target.data) throw new Error("Item not found");

  const { error } = await supabase
    .from("saved_items")
    .insert(courseId ? { user_id: userId, course_id: id } : { user_id: userId, lesson_id: id });
  // A second tab saved it first: it is saved either way.
  if (error && error.code !== "23505") throw new Error(`Could not save item: ${error.message}`);
  revalidatePath("/saved");
  return { saved: true };
}

/** Changes the display name. Column-level grants allow only name, avatar and reminders. */
export async function updateProfile(input: { fullName: string }): Promise<ActionResult> {
  const { userId } = await getUserAccess();
  const fullName = typeof input.fullName === "string" ? input.fullName.trim() : "";
  if (!fullName) return fail(MSG.nameRequired);
  if (fullName.length > MAX_NAME_LENGTH) return fail(MSG.nameTooLong);

  const { error } = await (await createServerClient())
    .from("profiles")
    .update({ full_name: fullName })
    .eq("id", userId);
  if (error) return fail(MSG.generic);
  refreshProfile();
  return { ok: true };
}

/**
 * Saves a photo the browser has already uploaded to `avatars/{uid}/{file}`.
 * The path must be one of the learner's own files (`isOwnAvatarPath`, which
 * the service role later signs) and the object must exist. The previous file
 * is deleted afterwards, if it too is one of the learner's own.
 */
export async function setAvatar(input: { path: string }): Promise<ActionResult> {
  const { userId } = await getUserAccess();
  const path = input.path;
  if (!isOwnAvatarPath(userId, path)) return fail(MSG.invalidAvatar);

  const files = createAdminClient().storage.from("avatars");
  const exists = await files.exists(path);
  if (exists.error || !exists.data) return fail(MSG.invalidAvatar);

  const supabase = await createServerClient();
  const previous = await supabase.from("profiles").select("avatar_path").eq("id", userId).maybeSingle();
  if (previous.error) return fail(MSG.generic);

  const { error } = await supabase.from("profiles").update({ avatar_path: path }).eq("id", userId);
  if (error) return fail(MSG.generic);

  const old = previous.data?.avatar_path;
  if (old && old !== path && isOwnAvatarPath(userId, old)) {
    // Best effort: a leftover file is harmless, a failed save is not.
    await files.remove([old]);
  }
  refreshProfile();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Email change
// ---------------------------------------------------------------------------

/**
 * Starts the change of a verified email: Supabase emails a code to the new
 * address and, with "secure email change", to the current one too (see
 * `verifyEmailChange`). An unverified email has no address to prove the change
 * with, so it goes through `startEmailRecovery` instead. An address that
 * belongs to another account is refused.
 */
export async function startEmailChange(input: { newEmail: string }): Promise<ActionResult> {
  const { userId } = await getUserAccess();
  const newEmail = typeof input.newEmail === "string" ? input.newEmail.trim().toLowerCase() : "";
  if (!z.email().safeParse(newEmail).success) return fail(MSG.invalidEmail);

  // Fail closed: a failed lookup must not look like "unverified" or "address is free".
  const admin = createAdminClient();
  const own = await admin.from("profiles").select("email, email_verified_at").eq("id", userId).maybeSingle();
  if (own.error || !own.data) return fail(MSG.generic);
  if (!own.data.email_verified_at) return fail(MSG.emailNeedsPhoneCode);
  // The row, not the session token: a token keeps the old address for up to
  // an hour after a server-side change.
  if (own.data.email.toLowerCase() === newEmail) return fail(MSG.sameEmail);
  const taken = await admin.from("profiles").select("id").eq("email", newEmail).maybeSingle();
  if (taken.error) return fail(MSG.generic);
  if (taken.data && taken.data.id !== userId) return fail(MSG.emailTaken);

  const supabase = await createServerClient();
  const { error } = await supabase.auth.updateUser({ email: newEmail });
  if (error) {
    if (error.code === "email_exists") return fail(MSG.emailTaken);
    if (error.code?.startsWith("over_") || error.status === 429) return fail(MSG.rateLimited);
    return fail(MSG.generic);
  }
  return { ok: true };
}

/** Sends a 6-digit code to the profile's email so the user can verify it. */
export async function startEmailVerification(): Promise<ActionResult> {
  const { userId } = await getUserAccess();
  const profile = await createAdminClient()
    .from("profiles")
    .select("email, email_verified_at")
    .eq("id", userId)
    .maybeSingle();
  if (profile.error || !profile.data) return fail(MSG.generic);
  if (profile.data.email_verified_at) return fail(MSG.alreadyVerified);

  const supabase = await createServerClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: profile.data.email,
    options: { shouldCreateUser: false },
  });
  if (error) {
    if (error.code?.startsWith("over_") || error.status === 429) return fail(MSG.rateLimited);
    return fail(MSG.generic);
  }
  return { ok: true };
}

/**
 * Checks the code and marks the email verified. It only counts when the code
 * proved the profile's current email for this same user, and the write is
 * limited to the row that still has that email.
 */
export async function verifyEmailCode(input: { token: string }): Promise<ActionResult> {
  const { userId } = await getUserAccess();
  const token = typeof input.token === "string" ? input.token.trim() : "";
  if (!EMAIL_CODE.test(token)) return fail(MSG.badCode);

  const admin = createAdminClient();
  const profile = await admin.from("profiles").select("email, email_verified_at").eq("id", userId).maybeSingle();
  if (profile.error || !profile.data) return fail(MSG.generic);
  if (profile.data.email_verified_at) return { ok: true };

  const supabase = await createServerClient();
  const { email } = profile.data;
  let checked;
  try {
    // The email is not proven yet: this code is what proves it.
    checked = await withCodeSignIn(userId, () => supabase.auth.verifyOtp({ email, token, type: "email" }));
  } catch (e) {
    console.error(e);
    return fail(MSG.generic);
  }
  const { data, error } = checked;
  if (error || !data.user) {
    if (error?.code?.startsWith("over_") || error?.status === 429) return fail(MSG.rateLimited);
    return fail(MSG.badCode);
  }
  if (data.user.id !== userId || data.user.email?.toLowerCase() !== email.toLowerCase()) {
    return fail(MSG.badCode);
  }

  const saved = await admin
    .from("profiles")
    .update({ email_verified_at: new Date().toISOString() })
    .eq("id", userId)
    .eq("email", email);
  if (saved.error) return fail(MSG.generic);
  refreshProfile();
  return { ok: true };
}

/**
 * Checks one emailed code (`verifyOtp`, type `email_change`). `email` is the
 * address the code was sent to, and must be the signed-in user's current or
 * pending address. `complete` is true once the change has gone through:
 * with secure email change that needs both codes in production, but the local
 * stack finishes after the first code, so the caller stops as soon as
 * `complete` is true. The trigger copies the new address to `profiles.email`.
 */
export async function verifyEmailChange(input: {
  email: string;
  token: string;
}): Promise<{ ok: true; complete: boolean } | { ok: false; error: string }> {
  const { userId } = await getUserAccess();
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const token = typeof input.token === "string" ? input.token.trim() : "";
  if (!EMAIL_CODE.test(token)) return fail(MSG.badCode);

  const supabase = await createServerClient();
  const { data: current, error: userError } = await supabase.auth.getUser();
  if (userError || !current.user) return fail(MSG.generic);
  const allowed = [current.user.email, current.user.new_email].filter(Boolean).map((e) => e!.toLowerCase());
  if (!allowed.includes(email)) return fail(MSG.badCode);

  const { data, error } = await supabase.auth.verifyOtp({ email, token, type: "email_change" });
  if (error || !data.user) {
    if (error?.code?.startsWith("over_") || error?.status === 429) {
      return fail(MSG.rateLimited);
    }
    return fail(MSG.badCode);
  }
  const complete = !data.user.new_email;
  if (complete) {
    // The new address was proved by a code, so it counts as verified. If this
    // write fails the email just stays "unverified", which is the safe side.
    const marked = await createAdminClient()
      .from("profiles")
      .update({ email_verified_at: new Date().toISOString() })
      .eq("id", userId);
    if (marked.error) console.error(marked.error);
    refreshProfile();
  }
  return { ok: true, complete };
}

// ---------------------------------------------------------------------------
// Mobile change
// ---------------------------------------------------------------------------

/** What the user is told about a WhatsApp send. */
function sendOutcome(result: SendResult): ActionResult {
  if (result === "sent") return { ok: true };
  if (result === "cooldown") return fail(MSG.phoneCooldown);
  if (result === "limit") return fail(MSG.phoneLimit);
  return fail(MSG.phoneSendFailed);
}

const PHONE_CHANGE_COOKIE = "phone_change";
const PHONE_CHANGE_MAX_AGE = 15 * 60; // seconds

/**
 * Sends a WhatsApp code to a new mobile number. The mobile signs in and resets
 * the password, so this needs the current password: a borrowed session alone
 * cannot move the account to another number. The CAPTCHA stops a script with
 * its own account from sending codes to number after number.
 * Refuses the learner's own number and one registered to someone else before
 * anything is sent. The number goes in a signed cookie, so
 * `verifyPhoneChange` only checks codes for a change this user started.
 */
export async function startPhoneChange(input: {
  phone: string;
  password: string;
  captchaToken?: string;
}): Promise<ActionResult> {
  const { userId } = await getUserAccess();
  const phone = normalizeIndianMobile(typeof input.phone === "string" ? input.phone : "");
  if (!phone) return fail(MSG.invalidPhone);
  const password = typeof input.password === "string" ? input.password : "";
  if (!password) return fail(MSG.passwordRequired);
  if (!(await verifyCaptcha(input.captchaToken))) return fail(MSG.captcha);

  // Fail closed: a failed lookup must not look like "number is free".
  const owner = await createAdminClient().from("profiles").select("id").eq("phone", phone).maybeSingle();
  if (owner.error) return fail(MSG.generic);
  if (owner.data) return fail(owner.data.id === userId ? MSG.samePhone : MSG.phoneTaken);

  try {
    // Asked of the auth server: the session token can hold an old address.
    const { data } = await (await createServerClient()).auth.getUser();
    const email = data.user?.email;
    if (!email) return fail(MSG.generic);
    const checked = await checkPassword(email, password);
    if (checked === "wrong") return fail(MSG.wrongPassword);
    if (checked === "limited") return fail(MSG.rateLimited);

    (await cookies()).set(PHONE_CHANGE_COOKIE, signPhoneChange(userId, phone), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: PHONE_CHANGE_MAX_AGE,
    });

    return sendOutcome(await sendPhoneCode(phone));
  } catch (e) {
    console.error(e);
    return fail(MSG.generic);
  }
}

/**
 * Checks the WhatsApp code for the number this user started changing to (from
 * the signed cookie, never from the client) and, if right, saves it as the
 * learner's mobile (service role: learners cannot write `profiles.phone`).
 */
export async function verifyPhoneChange(input: { code: string }): Promise<ActionResult> {
  const { userId } = await getUserAccess();
  const cookieStore = await cookies();
  const phone = readPhoneChange(userId, cookieStore.get(PHONE_CHANGE_COOKIE)?.value);
  if (!phone) return fail(MSG.phoneChangeExpired);
  const code = typeof input.code === "string" ? input.code.trim() : "";

  const admin = createAdminClient();
  try {
    const owner = await admin.from("profiles").select("id").eq("phone", phone).maybeSingle();
    if (owner.error) return fail(MSG.generic);
    if (owner.data) return fail(MSG.phoneTaken);

    const checked = await checkPhoneCode(phone, code);
    if (checked !== "ok") return fail(checked === "locked" ? MSG.phoneLocked : MSG.badCode);
  } catch (e) {
    console.error(e);
    return fail(MSG.generic);
  }

  const { error } = await admin.from("profiles").update({ phone }).eq("id", userId);
  // 23505: someone else saved this number after the check above.
  if (error) return fail(error.code === "23505" ? MSG.phoneTaken : MSG.generic);

  cookieStore.delete(PHONE_CHANGE_COOKIE);
  await clearPhoneCode(phone).catch((e) => console.error(e));
  refreshProfile();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Email change with a WhatsApp code
// ---------------------------------------------------------------------------

const EMAIL_RECOVERY_COOKIE = "email_recovery";

/**
 * For a user whose current email can't confirm a change: they lost access to
 * it, or never verified it. Proof is a WhatsApp code to the mobile already on
 * the account. Everything else is refused before anything is sent. The new
 * address goes in a signed cookie.
 */
export async function startEmailRecovery(input: { newEmail: string }): Promise<ActionResult> {
  const { userId } = await getUserAccess();
  const newEmail = typeof input.newEmail === "string" ? input.newEmail.trim().toLowerCase() : "";
  if (!z.email().safeParse(newEmail).success) return fail(MSG.invalidEmail);

  // Fail closed, as in `startEmailChange`.
  const admin = createAdminClient();
  const own = await admin.from("profiles").select("email, phone").eq("id", userId).maybeSingle();
  if (own.error || !own.data) return fail(MSG.generic);
  if (!own.data.phone) return fail(MSG.noPhone);
  if (own.data.email.toLowerCase() === newEmail) return fail(MSG.sameEmail);
  const taken = await admin.from("profiles").select("id").eq("email", newEmail).maybeSingle();
  if (taken.error) return fail(MSG.generic);
  if (taken.data && taken.data.id !== userId) return fail(MSG.emailTaken);

  try {
    (await cookies()).set(EMAIL_RECOVERY_COOKIE, signEmailRecovery(userId, newEmail), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: PHONE_CHANGE_MAX_AGE,
    });

    return sendOutcome(await sendPhoneCode(own.data.phone));
  } catch (e) {
    console.error(e);
    return fail(MSG.generic);
  }
}

/**
 * Checks the WhatsApp code and moves the account to the address from the
 * signed cookie. The new address has not been proved, so it is marked
 * unverified first: if anything fails halfway, the safe side is left. The old
 * address is told if it was verified; if not, it may be a stranger's.
 */
export async function verifyEmailRecovery(input: { code: string }): Promise<ActionResult> {
  const { userId } = await getUserAccess();
  const cookieStore = await cookies();
  const newEmail = readEmailRecovery(userId, cookieStore.get(EMAIL_RECOVERY_COOKIE)?.value);
  if (!newEmail) return fail(MSG.emailRecoveryExpired);
  const code = typeof input.code === "string" ? input.code.trim() : "";

  const admin = createAdminClient();
  const own = await admin.from("profiles").select("email, email_verified_at, phone").eq("id", userId).maybeSingle();
  if (own.error || !own.data) return fail(MSG.generic);
  const { email: oldEmail, phone, email_verified_at: verifiedAt } = own.data;
  if (!phone) return fail(MSG.noPhone);

  try {
    const taken = await admin.from("profiles").select("id").eq("email", newEmail).maybeSingle();
    if (taken.error) return fail(MSG.generic);
    if (taken.data && taken.data.id !== userId) return fail(MSG.emailTaken);

    const checked = await checkPhoneCode(phone, code);
    if (checked !== "ok") return fail(checked === "locked" ? MSG.phoneLocked : MSG.badCode);
  } catch (e) {
    console.error(e);
    return fail(MSG.generic);
  }

  const cleared = await admin.from("profiles").update({ email_verified_at: null }).eq("id", userId);
  if (cleared.error) return fail(MSG.generic);
  const { error } = await admin.auth.admin.updateUserById(userId, { email: newEmail, email_confirm: true });
  if (error) {
    const restored = await admin.from("profiles").update({ email_verified_at: verifiedAt }).eq("id", userId);
    if (restored.error) console.error(restored.error);
    return fail(error.code === "email_exists" ? MSG.emailTaken : MSG.generic);
  }

  cookieStore.delete(EMAIL_RECOVERY_COOKIE);
  await clearPhoneCode(phone).catch((e) => console.error(e));
  if (verifiedAt) await sendEmailChangedNotice(oldEmail);
  refreshProfile();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Password change
// ---------------------------------------------------------------------------

/**
 * Changes the password of someone who knows the current one. The server sets
 * it (Supabase's own change asks for an emailed code when the sign-in is more
 * than a day old), which ends every session of the account, so this device is
 * signed in again with the new password.
 */
export async function changePassword(input: {
  current: string;
  password: string;
  confirm: string;
}): Promise<ActionResult> {
  const { userId } = await getUserAccess();
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  const current = text(input.current);
  const password = text(input.password);
  if (!current) return fail(MSG.currentPasswordRequired);
  if (password.length < MIN_PASSWORD) return fail(MSG.passwordShort);
  if (password !== text(input.confirm)) return fail(MSG.passwordMismatch);
  if (password === current) return fail(MSG.samePassword);

  const admin = createAdminClient();
  const own = await admin.from("profiles").select("email").eq("id", userId).maybeSingle();
  if (own.error || !own.data) return fail(MSG.generic);
  const { email } = own.data;

  const checked = await checkPassword(email, current);
  if (checked === "wrong") return fail(MSG.wrongPassword);
  if (checked === "limited") return fail(MSG.rateLimited);

  const changed = await admin.auth.admin.updateUserById(userId, { password });
  if (changed.error) return fail(changed.error.code === "weak_password" ? MSG.passwordShort : MSG.generic);

  const supabase = await createServerClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  return error ? fail(MSG.passwordChangedSignIn) : { ok: true };
}
