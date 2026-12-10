import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { env } from "@/lib/env";
import { publicEnv } from "@/lib/env.public";

const names = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "NEXT_PUBLIC_GUIDE_VIDEO_URL",
  "NEXT_PUBLIC_RAZORPAY_KEY_ID",
  "NEXT_PUBLIC_TURNSTILE_SITE_KEY",
  "NEXT_PUBLIC_SITE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "CLOUDINARY_CLOUD_NAME",
  "CLOUDINARY_API_KEY",
  "CLOUDINARY_API_SECRET",
  "CLOUDINARY_AUTH_TOKEN_KEY",
  "CLOUDINARY_API_BASE",
  "RAZORPAY_KEY_ID",
  "RAZORPAY_KEY_SECRET",
  "RAZORPAY_WEBHOOK_SECRET",
  "RAZORPAY_API_BASE",
];

const saved: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const name of names) {
    saved[name] = process.env[name];
    delete process.env[name];
  }
  // Only Supabase is connected.
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
});

afterEach(() => {
  for (const name of names) {
    if (saved[name] === undefined) delete process.env[name];
    else process.env[name] = saved[name];
  }
});

describe("publicEnv (client-safe)", () => {
  it("reads the Supabase variables when nothing else is set", () => {
    expect(publicEnv.NEXT_PUBLIC_SUPABASE_URL).toBe("http://127.0.0.1:54321");
    expect(publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY).toBe("anon");
  });

  it("throws naming only the variable that is read and missing", () => {
    expect(() => publicEnv.NEXT_PUBLIC_RAZORPAY_KEY_ID).toThrow(
      "Missing environment variable NEXT_PUBLIC_RAZORPAY_KEY_ID. Copy .env.example to .env.local and fill it in.",
    );
  });

  it("treats an empty required variable as missing", () => {
    process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID = "";
    expect(() => publicEnv.NEXT_PUBLIC_RAZORPAY_KEY_ID).toThrow(
      /NEXT_PUBLIC_RAZORPAY_KEY_ID/,
    );
  });

  it("treats unset or empty guide video, site URL and Turnstile key as undefined", () => {
    expect(publicEnv.NEXT_PUBLIC_GUIDE_VIDEO_URL).toBeUndefined();
    process.env.NEXT_PUBLIC_GUIDE_VIDEO_URL = "";
    process.env.NEXT_PUBLIC_SITE_URL = "";
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = "";
    expect(publicEnv.NEXT_PUBLIC_GUIDE_VIDEO_URL).toBeUndefined();
    expect(publicEnv.NEXT_PUBLIC_SITE_URL).toBeUndefined();
    expect(publicEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY).toBeUndefined();
  });

  it("returns an optional variable when it is set", () => {
    process.env.NEXT_PUBLIC_GUIDE_VIDEO_URL = "v";
    expect(publicEnv.NEXT_PUBLIC_GUIDE_VIDEO_URL).toBe("v");
  });
});

describe("env (server-only)", () => {
  it("reads the Supabase variables when no other service is configured", () => {
    expect(env.SUPABASE_SERVICE_ROLE_KEY).toBe("service");
    expect(env.NEXT_PUBLIC_SUPABASE_URL).toBe("http://127.0.0.1:54321");
  });

  it.each(["CLOUDINARY_API_SECRET", "RAZORPAY_KEY_SECRET", "NEXT_PUBLIC_RAZORPAY_KEY_ID"] as const)(
    "throws naming %s when it is read and missing",
    (name) => {
      expect(() => env[name]).toThrow(
        `Missing environment variable ${name}. Copy .env.example to .env.local and fill it in.`,
      );
    },
  );

  it("reads a service's variables once they are set", () => {
    process.env.RAZORPAY_KEY_SECRET = "rs";
    expect(env.RAZORPAY_KEY_SECRET).toBe("rs");
  });

  it("treats empty API base overrides as undefined", () => {
    expect(env.CLOUDINARY_API_BASE).toBeUndefined();
    expect(env.CLOUDINARY_AUTH_TOKEN_KEY).toBeUndefined();
    process.env.RAZORPAY_API_BASE = "";
    expect(env.RAZORPAY_API_BASE).toBeUndefined();
    process.env.RAZORPAY_API_BASE = "http://127.0.0.1:9999";
    expect(env.RAZORPAY_API_BASE).toBe("http://127.0.0.1:9999");
  });
});
