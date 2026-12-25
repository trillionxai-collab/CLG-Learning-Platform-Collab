import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * The widget library adds Cloudflare's script once. If that fails, a form
 * mounted later is never told, so the failure has to be remembered outside the
 * form or its send button stays dead. Rendered on the server, which is enough
 * to read the hook's state.
 */

vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "site-key");
const { useCaptcha } = await import("@/components/auth/TurnstileField");

/** What a newly mounted form gets from the hook. */
function mount() {
  let captcha!: ReturnType<typeof useCaptcha>;
  renderToString(
    createElement(function Form() {
      captcha = useCaptcha();
      return null;
    }),
  );
  return captcha;
}

afterEach(() => vi.restoreAllMocks());

describe("useCaptcha", () => {
  it("is not ready before the widget answers", () => {
    expect(mount().ready).toBe(false);
  });

  it("a script that failed to load leaves every later form ready, not dead", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mount().field.onScriptFail();
    expect(mount().ready).toBe(true);
  });
});
