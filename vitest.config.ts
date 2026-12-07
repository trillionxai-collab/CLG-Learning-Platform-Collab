import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      // `server-only` throws outside a React Server environment; stub it so
      // server-only modules can be unit tested.
      "server-only": path.resolve(import.meta.dirname, "tests/unit/empty-module.ts"),
    },
  },
  test: {
    environment: "node",
    // The integration tests use supabase-js, which needs a global WebSocket
    // (Node 22+, or Node 20 behind this flag).
    execArgv: typeof WebSocket === "undefined" ? ["--experimental-websocket"] : [],
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],
  },
});
