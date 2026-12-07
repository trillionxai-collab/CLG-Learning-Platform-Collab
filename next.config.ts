import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Dev server only: also trust 127.0.0.1 and LAN addresses (e.g. testing on
  // a phone). Without this, Next 16 blocks the page's dev scripts from those
  // hosts, so client forms such as Sign In can't submit.
  allowedDevOrigins: ["127.0.0.1", "192.168.*.*"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
