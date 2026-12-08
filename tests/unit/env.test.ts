import { describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/env";
import { parsePublicEnv } from "@/lib/env.public";

const publicVars = {
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon",
  NEXT_PUBLIC_GUIDE_VIDEO_ID: "v",
  NEXT_PUBLIC_RAZORPAY_KEY_ID: "rk",
  NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
};

const serverVars = {
  SUPABASE_SERVICE_ROLE_KEY: "service",
  BUNNY_LIBRARY_ID: "1",
  BUNNY_API_KEY: "k",
  BUNNY_TOKEN_KEY: "t",
  RAZORPAY_KEY_ID: "rk",
  RAZORPAY_KEY_SECRET: "rs",
  RAZORPAY_WEBHOOK_SECRET: "rw",
};

describe("parsePublicEnv (client-safe)", () => {
  it("needs only NEXT_PUBLIC_* variables, no secrets", () => {
    const parsed = parsePublicEnv(publicVars);
    expect(parsed.NEXT_PUBLIC_RAZORPAY_KEY_ID).toBe("rk");
    expect(parsed.NEXT_PUBLIC_TURNSTILE_SITE_KEY).toBeUndefined();
  });

  it("names every missing or empty public variable", () => {
    expect(() =>
      parsePublicEnv({
        ...publicVars,
        NEXT_PUBLIC_SUPABASE_URL: undefined,
        NEXT_PUBLIC_RAZORPAY_KEY_ID: "",
      }),
    ).toThrow(/NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_RAZORPAY_KEY_ID/);
  });

  it("treats empty guide video, site URL and Turnstile key as not set", () => {
    const parsed = parsePublicEnv({
      ...publicVars,
      NEXT_PUBLIC_GUIDE_VIDEO_ID: "",
      NEXT_PUBLIC_SITE_URL: "",
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: "",
    });
    expect(parsed.NEXT_PUBLIC_GUIDE_VIDEO_ID).toBeUndefined();
    expect(parsed.NEXT_PUBLIC_SITE_URL).toBeUndefined();
    expect(parsed.NEXT_PUBLIC_TURNSTILE_SITE_KEY).toBeUndefined();
    expect(
      parsePublicEnv({ ...publicVars, NEXT_PUBLIC_GUIDE_VIDEO_ID: undefined })
        .NEXT_PUBLIC_GUIDE_VIDEO_ID,
    ).toBeUndefined();
  });
});

describe("parseEnv (server-only)", () => {
  const full = { ...publicVars, ...serverVars };

  it("accepts a full set without the optional Turnstile key", () => {
    expect(parseEnv(full).NEXT_PUBLIC_TURNSTILE_SITE_KEY).toBeUndefined();
    expect(parseEnv(full).RAZORPAY_KEY_SECRET).toBe("rs");
  });

  it("names every missing or empty server variable", () => {
    expect(() =>
      parseEnv({ ...full, BUNNY_API_KEY: undefined, RAZORPAY_KEY_SECRET: "" }),
    ).toThrow(/BUNNY_API_KEY, RAZORPAY_KEY_SECRET/);
  });

  it("also requires the public variables", () => {
    expect(() =>
      parseEnv({ ...full, NEXT_PUBLIC_SUPABASE_ANON_KEY: undefined }),
    ).toThrow(/NEXT_PUBLIC_SUPABASE_ANON_KEY/);
  });
});
