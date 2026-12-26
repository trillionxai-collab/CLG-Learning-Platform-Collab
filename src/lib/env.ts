import "server-only";
import { createEnv, publicOptional, publicReaders } from "./env.public";

/**
 * Server-only environment: secrets plus the public variables. Never import
 * this from client code (the `server-only` import fails the build if you do);
 * use `publicEnv` from `./env.public` there.
 *
 * Each variable is checked when it is read, so a missing Razorpay or Bunny
 * key only breaks the code that uses it, and `next build` and unit tests work
 * without any variables set.
 */
export const env = createEnv(
  {
    ...publicReaders,
    SUPABASE_SERVICE_ROLE_KEY: () => process.env.SUPABASE_SERVICE_ROLE_KEY,
    // Bunny Stream
    BUNNY_LIBRARY_ID: () => process.env.BUNNY_LIBRARY_ID,
    BUNNY_API_KEY: () => process.env.BUNNY_API_KEY, // library API key
    BUNNY_TOKEN_KEY: () => process.env.BUNNY_TOKEN_KEY, // token authentication key
    BUNNY_API_BASE: () => process.env.BUNNY_API_BASE,
    // Cloudflare Turnstile (CAPTCHA before a WhatsApp send)
    TURNSTILE_SECRET_KEY: () => process.env.TURNSTILE_SECRET_KEY,
    // Razorpay
    RAZORPAY_KEY_ID: () => process.env.RAZORPAY_KEY_ID,
    RAZORPAY_KEY_SECRET: () => process.env.RAZORPAY_KEY_SECRET,
    RAZORPAY_WEBHOOK_SECRET: () => process.env.RAZORPAY_WEBHOOK_SECRET,
    RAZORPAY_API_BASE: () => process.env.RAZORPAY_API_BASE,
    // WhatsApp codes (the client's n8n webhook)
    WHATSAPP_OTP_WEBHOOK_URL: () => process.env.WHATSAPP_OTP_WEBHOOK_URL,
    WHATSAPP_OTP_WEBHOOK_SECRET: () => process.env.WHATSAPP_OTP_WEBHOOK_SECRET,
    PHONE_CODE_SECRET: () => process.env.PHONE_CODE_SECRET,
    // The app's own mail (the same mailbox Supabase sends from)
    SMTP_HOST: () => process.env.SMTP_HOST,
    SMTP_PORT: () => process.env.SMTP_PORT,
    SMTP_USER: () => process.env.SMTP_USER,
    SMTP_PASSWORD: () => process.env.SMTP_PASSWORD,
  },
  [
    ...publicOptional,
    // Overrides of the API base URLs. Only for tests (local mocks).
    "BUNNY_API_BASE",
    "RAZORPAY_API_BASE",
    // When empty the CAPTCHA is skipped, except on Vercel production.
    "TURNSTILE_SECRET_KEY",
    // When empty the webhook is called without an Authorization header.
    "WHATSAPP_OTP_WEBHOOK_SECRET",
    // With no host the app sends no mail; Vercel production logs it.
    "SMTP_HOST",
    "SMTP_PORT",
    "SMTP_USER",
    "SMTP_PASSWORD",
  ],
);
