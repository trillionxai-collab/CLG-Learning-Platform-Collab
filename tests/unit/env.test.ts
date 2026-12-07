import { describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/env";

const full = {
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon",
  SUPABASE_SERVICE_ROLE_KEY: "service",
  BUNNY_LIBRARY_ID: "1",
  BUNNY_API_KEY: "k",
  BUNNY_TOKEN_KEY: "t",
  NEXT_PUBLIC_GUIDE_VIDEO_ID: "v",
  RAZORPAY_KEY_ID: "rk",
  NEXT_PUBLIC_RAZORPAY_KEY_ID: "rk",
  RAZORPAY_KEY_SECRET: "rs",
  RAZORPAY_WEBHOOK_SECRET: "rw",
  NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
};

describe("parseEnv", () => {
  it("accepts a full set without the optional Turnstile key", () => {
    expect(parseEnv(full).NEXT_PUBLIC_TURNSTILE_SITE_KEY).toBeUndefined();
  });

  it("names every missing or empty required variable", () => {
    const partial: Record<string, string | undefined> = {
      ...full,
      BUNNY_API_KEY: undefined,
      RAZORPAY_KEY_SECRET: "",
    };
    expect(() => parseEnv(partial)).toThrow(
      /BUNNY_API_KEY, RAZORPAY_KEY_SECRET/,
    );
  });
});
