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

export default defineConfig({
  testDir: "tests/e2e",
  use: { baseURL: "http://localhost:3000" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "npm run dev",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
  },
});
