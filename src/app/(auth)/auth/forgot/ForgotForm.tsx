"use client";

import { useState, useTransition, type FormEvent } from "react";
import { setNewPassword, startPasswordReset, verifyResetOtp } from "../../actions";
import { TurnstileField, useCaptcha } from "@/components/auth/TurnstileField";
import {
  AuthCard,
  AuthHeader,
  BackToSignIn,
  FormError,
  PasswordInput,
  PrimaryButton,
  SuccessBanner,
  codeInputClass,
  inputClass,
  labelClass,
  passwordProblem,
  useResendTimer,
} from "@/components/auth/ui";

type Step = "account" | "code" | "password";

/** Sign-in uses the same rule: anything with an @ is an email, the rest a mobile. */
const isEmail = (identifier: string) => identifier.includes("@");

export function ForgotForm() {
  const [step, setStep] = useState<Step>("account");
  const [identifier, setIdentifier] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // A mobile gets a WhatsApp code, which can be resent after 60 s.
  const byEmail = isEmail(identifier);
  const timer = useResendTimer(byEmail ? 30 : 60);
  const captcha = useCaptcha();

  function run(action: () => Promise<{ ok: true } | { ok: false; error: string }>, next?: Step) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) return setError(result.error);
      if (next) setStep(next);
    });
  }

  function sendCode(event?: FormEvent) {
    event?.preventDefault();
    run(async () => {
      const result = await startPasswordReset({ identifier, captchaToken: captcha.token });
      captcha.reset();
      if (result.ok) timer.restart();
      return result;
    }, "code");
  }

  function verifyCode(event: FormEvent) {
    event.preventDefault();
    run(() => verifyResetOtp({ identifier, token: code }), "password");
  }

  function resetPassword(event: FormEvent) {
    event.preventDefault();
    const problem = passwordProblem(password, confirm);
    if (problem) return setError(problem);
    // On success the action signs out and redirects to sign-in.
    run(() => setNewPassword({ password, confirm }));
  }

  return (
    <>
      <AuthCard>
        <AuthHeader
          icon="lock_reset"
          title="Reset password"
          subtitle="Get a code on your verified email or on WhatsApp to set a new password."
        />

        {step === "account" && (
          <form onSubmit={sendCode} className="flex flex-col gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="fp-account" className={labelClass}>
                Registered Email or Mobile Number
              </label>
              <input
                id="fp-account"
                type="text"
                autoComplete="username"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="you@example.com or 98765 43210"
                className={inputClass}
              />
            </div>
            <TurnstileField {...captcha.field} />
            <FormError message={error} />
            <PrimaryButton type="submit" disabled={pending || !captcha.ready}>
              Send Code
            </PrimaryButton>
          </form>
        )}

        {step === "code" && (
          <form onSubmit={verifyCode} className="flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between rounded-md bg-surface-container-low p-gutter-sm">
              <span className="truncate font-body text-body-sm text-on-surface-variant">
                {byEmail ? `Code sent to ${identifier}` : `Code sent on WhatsApp to ${identifier}`}
              </span>
              <button
                type="button"
                onClick={() => {
                  setCode("");
                  setError(null);
                  setStep("account");
                }}
                className="shrink-0 font-label text-label-md text-primary"
              >
                Change
              </button>
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="fp-otp" className={labelClass}>
                Enter {byEmail ? 6 : 4}-digit code
              </label>
              <input
                id="fp-otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={byEmail ? 6 : 4}
                required
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                placeholder={byEmail ? "• • • • • •" : "• • • •"}
                className={codeInputClass}
              />
              <div className="flex items-center justify-between pt-gutter-xs">
                <span className="font-body text-body-sm text-on-surface-variant tabular-nums">
                  {timer.left > 0 ? `Resend in ${timer.clock}` : "Didn't get the code?"}
                </span>
                <button
                  type="button"
                  onClick={() => sendCode()}
                  disabled={timer.left > 0 || pending || !captcha.ready}
                  className="font-label text-label-md text-primary disabled:text-on-surface-variant"
                >
                  Resend Code
                </button>
              </div>
            </div>
            {/* Only once a resend is offered: a new code needs a new check. */}
            {timer.left === 0 && <TurnstileField {...captcha.field} />}
            <FormError message={error} />
            <PrimaryButton type="submit" disabled={pending}>
              Verify Code
            </PrimaryButton>
          </form>
        )}

        {step === "password" && (
          <form onSubmit={resetPassword} className="flex flex-col gap-gutter-md">
            <SuccessBanner>Code verified</SuccessBanner>
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="fp-new-pw" className={labelClass}>
                New Password
              </label>
              <PasswordInput
                id="fp-new-pw"
                autoComplete="new-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
              />
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="fp-confirm-pw" className={labelClass}>
                Confirm New Password
              </label>
              <PasswordInput
                id="fp-confirm-pw"
                autoComplete="new-password"
                required
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="Re-enter new password"
              />
            </div>
            <FormError message={error} />
            <PrimaryButton type="submit" disabled={pending}>
              Reset Password
            </PrimaryButton>
          </form>
        )}
      </AuthCard>
      <BackToSignIn />
    </>
  );
}
