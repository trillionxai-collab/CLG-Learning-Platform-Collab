import "server-only";
import { createTransport } from "nodemailer";
import { env } from "@/lib/env";

/**
 * Mail the app sends itself. Everything else (codes, the notice after a normal
 * email change) is sent by Supabase, through the same mailbox.
 */

const FROM = { name: "Cannalogic", address: "noreply@cannalogic.in" };
const TIMEOUT_MS = 10_000;

/** The words of supabase/templates/email_changed.html. They must not name the new address. */
const EMAIL_CHANGED = [
  "The email address on your Cannalogic account was changed.",
  "If you didn't make this change, contact Cannalogic.",
];

/**
 * Tells the old address that the account's email was changed. Supabase does
 * this only for a change made with emailed codes, not for one the server
 * makes. Never throws: the change is already done, so a failed send is logged.
 */
export async function sendEmailChangedNotice(oldEmail: string): Promise<void> {
  const host = env.SMTP_HOST;
  if (!host) {
    if (process.env.VERCEL_ENV === "production") {
      console.error("SMTP_HOST is not set: the old address was not told.");
    }
    return;
  }

  const port = Number(env.SMTP_PORT ?? 465);
  const user = env.SMTP_USER;
  try {
    await createTransport({
      host,
      port,
      secure: port === 465,
      // Any other port starts unencrypted: never send the login that way.
      requireTLS: Boolean(user) && port !== 465,
      auth: user ? { user, pass: env.SMTP_PASSWORD } : undefined,
      connectionTimeout: TIMEOUT_MS,
      greetingTimeout: TIMEOUT_MS,
      socketTimeout: TIMEOUT_MS,
    }).sendMail({
      from: FROM,
      to: oldEmail,
      subject: "Your Cannalogic email address was changed",
      text: EMAIL_CHANGED.join("\n\n"),
      html: EMAIL_CHANGED.map((line) => `<p>${line}</p>`).join("\n"),
    });
  } catch (error) {
    // The code only: SMTP error messages repeat the address.
    console.error("The old address was not told:", (error as { code?: string }).code ?? "unknown error");
  }
}
