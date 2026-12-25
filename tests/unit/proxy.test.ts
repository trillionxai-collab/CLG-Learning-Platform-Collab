import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { proxy } from "@/proxy";

/** The route guard: who is sent where, from the token claims alone. */

let claims: { user_role: string; signup_complete: boolean } | null;
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: { getClaims: async () => ({ data: claims && { claims } }) },
  }),
}));

const ADMIN = { user_role: "admin", signup_complete: true };
const LEARNER = { user_role: "learner", signup_complete: true };

/** Where the proxy redirects to, or null when the page is served. */
const location = async (path: string) =>
  (await proxy(new NextRequest(`http://localhost${path}`))).headers.get("location");

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
});

describe("an admin account is not a learner", () => {
  it.each([
    "/",
    "/?q=x",
    "/profile",
    "/my-courses",
    "/saved",
    "/checkout",
    "/checkout/success",
    "/courses/a",
    "/courses/a/lessons/1",
    "/certificates/CL-1",
    "/administrator",
    "/no-such-page",
  ])("sends an admin on %s to /admin", async (path) => {
    claims = ADMIN;
    expect(await location(path)).toBe("http://localhost/admin");
  });

  it.each(["/admin", "/admin/users", "/auth/forgot", "/auth/signout", "/terms", "/privacy", "/refund"])(
    "leaves an admin on %s",
    async (path) => {
      claims = ADMIN;
      expect(await location(path)).toBeNull();
    },
  );

  it("routes learners and signed-out visitors as before", async () => {
    claims = LEARNER;
    expect(await location("/")).toBeNull();
    expect(await location("/profile")).toBeNull();
    expect(await location("/admin")).toBe("http://localhost/");
    claims = null;
    expect(await location("/profile")).toBe("http://localhost/auth");
  });
});
