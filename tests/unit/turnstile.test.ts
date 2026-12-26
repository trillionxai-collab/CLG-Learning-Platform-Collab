import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** The server-side Turnstile check. Only Cloudflare's endpoint is faked. */

const URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const answer = (body: unknown, ok = true) => ({ ok, status: ok ? 200 : 500, json: async () => body }) as Response;
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(answer({ success: true }));
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "site-key");
  vi.stubEnv("TURNSTILE_SECRET_KEY", "secret-key");
  vi.stubEnv("VERCEL_ENV", "");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const { verifyCaptcha } = await import("@/lib/turnstile");

// The CAPTCHA is on only with both keys: without one of them the codes are
// still sent, also on Vercel production (the user's decision, 2026-12-26).
describe("verifyCaptcha without both keys", () => {
  it.each([
    ["neither key", "", ""],
    ["no secret", "site-key", ""],
    ["no site key, so the form shows no CAPTCHA", "", "secret-key"],
  ])("lets every send through with %s", async (_label, siteKey, secret) => {
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", siteKey);
    vi.stubEnv("TURNSTILE_SECRET_KEY", secret);
    for (const env of ["", "preview", "production"]) {
      vi.stubEnv("VERCEL_ENV", env);
      await expect(verifyCaptcha(undefined)).resolves.toBe(true);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("verifyCaptcha with both keys", () => {
  it.each([[undefined], [""], [42], [null], ["x".repeat(2049)]])("refuses token %# without asking", async (token) => {
    await expect(verifyCaptcha(token)).resolves.toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("asks Cloudflare with the secret and the token", async () => {
    await expect(verifyCaptcha("the-token")).resolves.toBe(true);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(URL);
    expect(init?.method).toBe("POST");
    expect(Object.fromEntries(init?.body as URLSearchParams)).toEqual({ secret: "secret-key", response: "the-token" });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("refuses when Cloudflare says no", async () => {
    fetchMock.mockResolvedValue(answer({ success: false, "error-codes": ["timeout-or-duplicate"] }));
    await expect(verifyCaptcha("t")).resolves.toBe(false);
  });

  it("refuses when Cloudflare answers with an error", async () => {
    fetchMock.mockResolvedValue(answer({ success: true }, false));
    await expect(verifyCaptcha("t")).resolves.toBe(false);
  });

  it("refuses when Cloudflare cannot be reached", async () => {
    fetchMock.mockRejectedValue(new Error("network down"));
    await expect(verifyCaptcha("t")).resolves.toBe(false);
  });
});
