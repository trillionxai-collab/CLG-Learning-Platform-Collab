import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// Tests talk to the local Supabase stack directly (setup, checks, cleanup),
// so they need the same .env.local as the app.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

// supabase-js (used by the test helpers) needs a global WebSocket. Node 22+
// has one; Node 20 only behind this flag. Workers inherit NODE_OPTIONS.
if (typeof WebSocket === "undefined") {
  process.env.NODE_OPTIONS = `${process.env.NODE_OPTIONS ?? ""} --experimental-websocket`.trim();
}

// Checkout tests never call real Razorpay: the dev server creates orders
// against this local mock (tests/e2e/razorpay-mock.mjs).
const RAZORPAY_MOCK_PORT = 4010;

// Admin content tests never call real Cloudinary: the dev server's API calls
// and the browser's chunked uploads go to this local mock
// (tests/e2e/cloudinary-mock.mjs).
const CLOUDINARY_MOCK_PORT = 4011;

// Sign-up and reset tests never send real WhatsApp messages: the dev server
// posts codes to this local stand-in for the n8n webhook
// (tests/e2e/whatsapp-mock.mjs).
const WHATSAPP_MOCK_PORT = 4012;

// Set E2E_BASE_URL to run against a server you started yourself on another port.
const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "tests/e2e",
  // Local GoTrue sign-in rate limits make the default worker count flaky.
  workers: 2,
  use: { baseURL: BASE_URL },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  // With reuseExistingServer, a dev server you started yourself is reused as
  // is: it needs RAZORPAY_API_BASE=http://127.0.0.1:4010/v1 for checkout tests,
  // the CLOUDINARY_* values below for the admin content tests and the
  // WHATSAPP_*/PHONE_CODE_SECRET values for the auth tests.
  webServer: [
    {
      command: "node tests/e2e/razorpay-mock.mjs",
      url: `http://127.0.0.1:${RAZORPAY_MOCK_PORT}/health`,
      env: { RAZORPAY_MOCK_PORT: String(RAZORPAY_MOCK_PORT) },
      reuseExistingServer: !process.env.CI,
    },
    {
      command: "node tests/e2e/cloudinary-mock.mjs",
      url: `http://127.0.0.1:${CLOUDINARY_MOCK_PORT}/health`,
      env: { CLOUDINARY_MOCK_PORT: String(CLOUDINARY_MOCK_PORT) },
      reuseExistingServer: !process.env.CI,
    },
    {
      command: "node tests/e2e/whatsapp-mock.mjs",
      url: `http://127.0.0.1:${WHATSAPP_MOCK_PORT}/health`,
      env: { WHATSAPP_MOCK_PORT: String(WHATSAPP_MOCK_PORT) },
      reuseExistingServer: !process.env.CI,
    },
    {
      command: "npm run dev",
      url: BASE_URL,
      env: {
        RAZORPAY_API_BASE: `http://127.0.0.1:${RAZORPAY_MOCK_PORT}/v1`,
        // These override the demo account in .env.local.
        CLOUDINARY_API_BASE: `http://127.0.0.1:${CLOUDINARY_MOCK_PORT}`,
        CLOUDINARY_CLOUD_NAME: "local",
        CLOUDINARY_API_KEY: "e2e-key",
        CLOUDINARY_API_SECRET: "e2e-secret",
        WHATSAPP_OTP_WEBHOOK_URL: `http://127.0.0.1:${WHATSAPP_MOCK_PORT}/webhook/sent-otp`,
        WHATSAPP_OTP_WEBHOOK_SECRET: "",
        PHONE_CODE_SECRET: "e2e-phone-code-secret",
      },
      reuseExistingServer: !process.env.CI,
    },
  ],
});
