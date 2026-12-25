"use client";

import { Turnstile } from "@marsidev/react-turnstile";
import { useState, useSyncExternalStore } from "react";
import { publicEnv } from "@/lib/env.public";

// The library adds Cloudflare's script once, so a form mounted after it failed
// to load is never told. The failure is kept here, for every form.
let scriptFailed = false;
const listeners = new Set<() => void>();
const readScriptFailed = () => scriptFailed;

function failScript() {
  scriptFailed = true;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/**
 * Cloudflare Turnstile captcha, for the forms that send a WhatsApp code.
 * Renders nothing when NEXT_PUBLIC_TURNSTILE_SITE_KEY is empty or unset
 * (local development). The server checks the token (`verifyCaptcha`).
 */
export function TurnstileField({
  onToken,
  onFail,
  onScriptFail,
  resetKey,
}: {
  onToken: (token: string | undefined) => void;
  onFail: () => void;
  onScriptFail: () => void;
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
      onError={() => {
        onToken(undefined);
        onFail();
      }}
      onUnsupported={onFail}
      scriptOptions={{ onError: onScriptFail }}
    />
  );
}

/**
 * Token state for one form's TurnstileField: `<TurnstileField {...captcha.field} />`,
 * disable the send button until `captcha.ready`, send `captcha.token`, then
 * `captcha.reset()` (a token works only once).
 *
 * `ready` is also true once the widget or its script has failed, so the button
 * is never silently dead: the send then gets the server's refusal.
 */
export function useCaptcha() {
  const [token, setToken] = useState<string | undefined>();
  const [failed, setFailed] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const scriptDown = useSyncExternalStore(subscribe, readScriptFailed, readScriptFailed);
  return {
    token,
    ready: !publicEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY || token !== undefined || failed || scriptDown,
    field: { onToken: setToken, onFail: () => setFailed(true), onScriptFail: failScript, resetKey },
    reset: () => {
      setToken(undefined);
      setResetKey((k) => k + 1);
    },
  };
}
