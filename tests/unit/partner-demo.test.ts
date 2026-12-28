import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { DEMO_COOKIE, demoOn } from "@/lib/demo";
import { ALL_DAYS, chartPoints, hasStarted, learners, links, total } from "@/lib/partner-demo";
import { proxy } from "@/proxy";

afterEach(() => vi.unstubAllEnvs());

describe("where the affiliate demo opens", () => {
  it.each([
    ["production", "production", false],
    ["preview", "production", true],
    ["", "development", true],
    ["", "production", false],
  ])("VERCEL_ENV=%s NODE_ENV=%s -> %s", (vercel, node, open) => {
    vi.stubEnv("VERCEL_ENV", vercel);
    vi.stubEnv("NODE_ENV", node as "production");
    expect(demoOn()).toBe(open);
  });

  const visit = (path: string, cookie?: string) =>
    proxy(new NextRequest(`https://example.com${path}`, { headers: cookie ? { cookie } : {} }));

  it("asks for the demo sign-in first", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    expect((await visit("/partner/learners")).headers.get("location")).toBe("https://example.com/demo");
    expect((await visit("/partner/learners", `${DEMO_COOKIE}=1`)).headers.get("location")).toBeNull();
  });

  it("is an ordinary closed page on the live site, even with the demo cookie", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test");
    for (const path of ["/demo", "/partner"]) {
      expect((await visit(path, `${DEMO_COOKIE}=1`)).headers.get("location")).toBe("https://example.com/auth");
    }
  });
});

describe("the sample numbers agree with each other", () => {
  it("counts every learner once, and never more sign-ups than clicks", () => {
    expect(total("signups", ALL_DAYS)).toBe(learners.length);
    expect(total("started", ALL_DAYS)).toBe(learners.filter(hasStarted).length);
    for (const link of links) {
      expect(total("clicks", ALL_DAYS, link)).toBeGreaterThan(total("signups", ALL_DAYS, link));
    }
  });

  it.each([7, 28, ALL_DAYS])("draws the same total as it writes, for %i days", (days) => {
    const drawn = chartPoints("clicks", days).reduce((sum, p) => sum + p.value, 0);
    expect(drawn).toBe(total("clicks", days));
  });
});
