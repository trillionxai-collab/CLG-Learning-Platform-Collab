import "server-only";
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * 4-digit codes for mobile numbers, sent on WhatsApp through the client's n8n
 * webhook (`POST {phone, otp}`). Only an HMAC of the code is stored; the
 * limits (60 s between codes, 5-minute codes, 10 codes and 10 wrong tries a
 * day) live in the SQL functions, which lock the row.
 *
 * Phones are E.164 (`+91XXXXXXXXXX`, from `normalizeIndianMobile`). Database
 * errors throw; callers turn them into the generic message.
 */

/** How long after a send "Resend Code" may follow it without a new CAPTCHA. */
const RESEND_WINDOW_MS = 15 * 60 * 1000;

/** n8n answers as soon as the workflow starts, so this is only for a hung server. */
const WEBHOOK_TIMEOUT_MS = 10_000;

export type SendResult = "sent" | "cooldown" | "limit" | "failed";
export type CheckResult = "ok" | "wrong" | "expired" | "locked";

function hashCode(phone: string, code: string): string {
  return createHmac("sha256", env.PHONE_CODE_SECRET).update(`${phone}:${code}`).digest("hex");
}

/**
 * Ties a mobile change to the user who started it: `phone.hmac` for a cookie.
 * `readPhoneChange` returns the phone only for the same user and an intact tag.
 */
export function signPhoneChange(userId: string, phone: string): string {
  const tag = createHmac("sha256", env.PHONE_CODE_SECRET).update(`phone-change:${userId}:${phone}`).digest("hex");
  return `${phone}.${tag}`;
}

export function readPhoneChange(userId: string, value: string | undefined): string | null {
  const phone = value?.split(".")[0] ?? "";
  if (!/^\+91[6-9]\d{9}$/.test(phone)) return null;
  const expected = Buffer.from(signPhoneChange(userId, phone));
  const given = Buffer.from(value!);
  return expected.length === given.length && timingSafeEqual(expected, given) ? phone : null;
}

/**
 * The same for lost-email recovery: `email.hmac`, so `verifyEmailRecovery`
 * only moves the account to the address this user asked for.
 */
export function signEmailRecovery(userId: string, email: string): string {
  const tag = createHmac("sha256", env.PHONE_CODE_SECRET).update(`email-recovery:${userId}:${email}`).digest("hex");
  return `${email}.${tag}`;
}

export function readEmailRecovery(userId: string, value: string | undefined): string | null {
  const email = value?.slice(0, value.lastIndexOf(".")) ?? "";
  if (!email.includes("@")) return null;
  const expected = Buffer.from(signEmailRecovery(userId, email));
  const given = Buffer.from(value!);
  return expected.length === given.length && timingSafeEqual(expected, given) ? email : null;
}

/** How long a checked reset code allows a new password to be set. */
export const PASSWORD_RESET_SECONDS = 15 * 60;

const passwordResetTag = (userId: string, expires: string) =>
  createHmac("sha256", env.PHONE_CODE_SECRET).update(`password-reset:${userId}:${expires}`).digest("hex");

/**
 * Proof that this user just passed a reset code: `expires.hmac` for a cookie.
 * The expiry is signed, so it holds even if the cookie is kept longer.
 */
export function signPasswordReset(userId: string): string {
  const expires = String(Date.now() + PASSWORD_RESET_SECONDS * 1000);
  return `${expires}.${passwordResetTag(userId, expires)}`;
}

export function checkPasswordReset(userId: string, value: string | undefined): boolean {
  const [expires, tag] = value?.split(".") ?? [];
  if (!expires || !tag || Number(expires) <= Date.now()) return false;
  const expected = Buffer.from(passwordResetTag(userId, expires));
  const given = Buffer.from(tag);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

async function postToWebhook(phone: string, otp: string): Promise<boolean> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const secret = env.WHATSAPP_OTP_WEBHOOK_SECRET;
  if (secret) headers.Authorization = `Bearer ${secret}`;
  try {
    const res = await fetch(env.WHATSAPP_OTP_WEBHOOK_URL, {
      method: "POST",
      headers,
      body: JSON.stringify({ phone, otp }),
      signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
    });
    if (!res.ok) console.error("WhatsApp code webhook: HTTP", res.status);
    return res.ok;
  } catch (error) {
    console.error("WhatsApp code webhook failed", error);
    return false;
  }
}

/**
 * Makes a new code for the phone (replacing any earlier one) and sends it.
 * 'cooldown' and 'limit' send nothing. 'failed' means the code was stored
 * but the webhook didn't take it; the 60-second wait still applies.
 */
export async function sendPhoneCode(phone: string): Promise<SendResult> {
  const code = String(randomInt(0, 10_000)).padStart(4, "0");
  const { data, error } = await createAdminClient().rpc("store_phone_code", {
    p_phone: phone,
    p_code_hash: hashCode(phone, code),
  });
  if (error) throw new Error(`Could not store the phone code: ${error.message}`);
  if (data === "cooldown" || data === "limit") return data;
  return (await postToWebhook(phone, code)) ? "sent" : "failed";
}

/** Checks a code; 'ok' marks the phone verified and uses the code up. */
export async function checkPhoneCode(phone: string, code: string): Promise<CheckResult> {
  if (!/^\d{4}$/.test(code)) return "wrong";
  const { data, error } = await createAdminClient().rpc("check_phone_code", {
    p_phone: phone,
    p_code_hash: hashCode(phone, code),
  });
  if (error) throw new Error(`Could not check the phone code: ${error.message}`);
  return data as CheckResult;
}

/**
 * True if a code was sent to this phone in the last 15 minutes. Sign-up's
 * resend requires it and asks for no CAPTCHA, so an older row (an abandoned
 * sign-up, a password reset) must not let anyone message the number.
 */
export async function hasPhoneCode(phone: string): Promise<boolean> {
  const { data, error } = await createAdminClient()
    .from("phone_codes")
    .select("phone")
    .eq("phone", phone)
    .gt("sent_at", new Date(Date.now() - RESEND_WINDOW_MS).toISOString())
    .maybeSingle();
  if (error) throw new Error(`Could not read the phone code: ${error.message}`);
  return data !== null;
}

/** Forgets the phone's code (after sign-up has used the verification). */
export async function clearPhoneCode(phone: string): Promise<void> {
  const { error } = await createAdminClient().from("phone_codes").delete().eq("phone", phone);
  if (error) throw new Error(`Could not clear the phone code: ${error.message}`);
}
