import "server-only";
import { createEnv, publicOptional, publicReaders } from "./env.public";

/**
 * Server-only environment: secrets plus the public variables. Never import
 * this from client code (the `server-only` import fails the build if you do);
 * use `publicEnv` from `./env.public` there.
 *
 * Each variable is checked when it is read, so a missing Razorpay or Cloudinary
 * key only breaks the code that uses it, and `next build` and unit tests work
 * without any variables set.
 */
export const env = createEnv(
  {
    ...publicReaders,
    SUPABASE_SERVICE_ROLE_KEY: () => process.env.SUPABASE_SERVICE_ROLE_KEY,
    // Cloudinary (lesson videos)
    CLOUDINARY_CLOUD_NAME: () => process.env.CLOUDINARY_CLOUD_NAME,
    CLOUDINARY_API_KEY: () => process.env.CLOUDINARY_API_KEY,
    CLOUDINARY_API_SECRET: () => process.env.CLOUDINARY_API_SECRET,
    CLOUDINARY_AUTH_TOKEN_KEY: () => process.env.CLOUDINARY_AUTH_TOKEN_KEY, // needs Cloudinary token-based access
    CLOUDINARY_API_BASE: () => process.env.CLOUDINARY_API_BASE,
    // Razorpay
    RAZORPAY_KEY_ID: () => process.env.RAZORPAY_KEY_ID,
    RAZORPAY_KEY_SECRET: () => process.env.RAZORPAY_KEY_SECRET,
    RAZORPAY_WEBHOOK_SECRET: () => process.env.RAZORPAY_WEBHOOK_SECRET,
    RAZORPAY_API_BASE: () => process.env.RAZORPAY_API_BASE,
    // WhatsApp codes (the client's n8n webhook)
    WHATSAPP_OTP_WEBHOOK_URL: () => process.env.WHATSAPP_OTP_WEBHOOK_URL,
    WHATSAPP_OTP_WEBHOOK_SECRET: () => process.env.WHATSAPP_OTP_WEBHOOK_SECRET,
    PHONE_CODE_SECRET: () => process.env.PHONE_CODE_SECRET,
  },
  [
    ...publicOptional,
    // Overrides of the API base URLs. Only for tests (local mocks).
    "CLOUDINARY_API_BASE",
    "RAZORPAY_API_BASE",
    // When empty, signed video URLs carry no expiring token.
    "CLOUDINARY_AUTH_TOKEN_KEY",
    // When empty the webhook is called without an Authorization header.
    "WHATSAPP_OTP_WEBHOOK_SECRET",
  ],
);
