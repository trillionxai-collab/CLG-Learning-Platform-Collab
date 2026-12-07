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

export default defineConfig({
  testDir: "tests/e2e",
  use: { baseURL: "http://localhost:3000" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  // With reuseExistingServer, a dev server you started yourself is reused as
  // is: it needs RAZORPAY_API_BASE=http://127.0.0.1:4010/v1 for checkout tests.
  webServer: [
    {
      command: "node tests/e2e/razorpay-mock.mjs",
      url: `http://127.0.0.1:${RAZORPAY_MOCK_PORT}/health`,
      env: { RAZORPAY_MOCK_PORT: String(RAZORPAY_MOCK_PORT) },
      reuseExistingServer: !process.env.CI,
    },
    {
      command: "npm run dev",
      url: "http://localhost:3000",
      env: { RAZORPAY_API_BASE: `http://127.0.0.1:${RAZORPAY_MOCK_PORT}/v1` },
      reuseExistingServer: !process.env.CI,
    },
  ],
});
