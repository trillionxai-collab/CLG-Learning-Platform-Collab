import "server-only";
import { env } from "@/lib/env";

/**
 * Checks a Cloudflare Turnstile token before a WhatsApp code is sent to a
 * number the caller chose. Anything but a clear "yes" from Cloudflare is a no.
 *
 * With no secret the check is skipped (local, previews, tests), except on
 * Vercel production, where it refuses so a forgotten key cannot go unnoticed.
 */

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
/** Cloudflare's own limit on a token's length. */
const MAX_TOKEN_LENGTH = 2048;
const TIMEOUT_MS = 10_000;

export async function verifyCaptcha(token: unknown): Promise<boolean> {
  const secret = env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    if (process.env.VERCEL_ENV !== "production") return true;
    console.error("TURNSTILE_SECRET_KEY is not set: refusing to send codes.");
    return false;
  }
  if (typeof token !== "string" || !token || token.length > MAX_TOKEN_LENGTH) return false;

  try {
    const res = await fetch(VERIFY_URL, {
      method: "POST",
      body: new URLSearchParams({ secret, response: token }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      console.error("Turnstile check: HTTP", res.status);
      return false;
    }
    return ((await res.json()) as { success?: boolean }).success === true;
  } catch (error) {
    console.error("Turnstile check failed", error);
    return false;
  }
}
