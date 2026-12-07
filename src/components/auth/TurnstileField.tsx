"use client";

import { Turnstile } from "@marsidev/react-turnstile";
import { useState } from "react";
import { publicEnv } from "@/lib/env.public";

/**
 * Cloudflare Turnstile captcha. Renders nothing when
 * NEXT_PUBLIC_TURNSTILE_SITE_KEY is empty or unset (local development); the
 * forms then send no token. A token can be used only once, so the form calls
 * `reset()` from `useCaptcha` after each submit, which remounts the widget.
 */
export function TurnstileField({
  onToken,
  resetKey,
}: {
  onToken: (token: string | undefined) => void;
  resetKey: number;
}) {
  const siteKey = publicEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  if (!siteKey) return null;

  return (
    <Turnstile
      key={resetKey}
      siteKey={siteKey}
      options={{ size: "flexible" }}
      onSuccess={onToken}
      onExpire={() => onToken(undefined)}
      onError={() => onToken(undefined)}
    />
  );
}

/**
 * Token state for one form's TurnstileField:
 * `<TurnstileField {...captcha.field} />`, send `captcha.token`, then
 * `captcha.reset()`.
 */
export function useCaptcha() {
  const [token, setToken] = useState<string | undefined>();
  const [resetKey, setResetKey] = useState(0);
  return {
    token,
    field: { onToken: setToken, resetKey },
    reset: () => {
      setToken(undefined);
      setResetKey((k) => k + 1);
    },
  };
}
