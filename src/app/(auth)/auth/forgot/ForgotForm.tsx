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

type Step = "email" | "code" | "password";

export function ForgotForm() {
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const timer = useResendTimer();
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
      const result = await startPasswordReset({ email, captchaToken: captcha.token });
      captcha.reset();
      if (result.ok) timer.restart();
      return result;
    }, "code");
  }

  function verifyCode(event: FormEvent) {
    event.preventDefault();
    run(() => verifyResetOtp({ email, token: code }), "password");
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
          subtitle="Verify your registered email with a code to set a new password."
        />

        {step === "email" && (
          <form onSubmit={sendCode} className="flex flex-col gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="fp-email" className={labelClass}>
                Registered Email
              </label>
              <input
                id="fp-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className={inputClass}
              />
            </div>
            <FormError message={error} />
            <TurnstileField {...captcha.field} />
            <PrimaryButton type="submit" disabled={pending}>
              Send Code
            </PrimaryButton>
          </form>
        )}

        {step === "code" && (
          <form onSubmit={verifyCode} className="flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between rounded-md bg-surface-container-low p-gutter-sm">
              <span className="truncate font-body text-body-sm text-on-surface-variant">
                Code sent to {email}
              </span>
              <button
                type="button"
                onClick={() => {
                  setCode("");
                  setError(null);
                  setStep("email");
                }}
                className="shrink-0 font-label text-label-md text-primary"
              >
                Change
              </button>
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="fp-otp" className={labelClass}>
                Enter 6-digit code
              </label>
              <input
                id="fp-otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                placeholder="• • • • • •"
                className={codeInputClass}
              />
              <div className="flex items-center justify-between pt-gutter-xs">
                <span className="font-body text-body-sm text-on-surface-variant tabular-nums">
                  {timer.left > 0 ? `Resend in ${timer.clock}` : "Didn't get the code?"}
                </span>
                <button
                  type="button"
                  onClick={() => sendCode()}
                  disabled={timer.left > 0 || pending}
                  className="font-label text-label-md text-primary disabled:text-on-surface-variant"
                >
                  Resend Code
                </button>
              </div>
            </div>
            <FormError message={error} />
            <TurnstileField {...captcha.field} />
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
