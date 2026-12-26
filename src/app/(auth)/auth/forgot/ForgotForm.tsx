"use client";

import { useState, useTransition, type FormEvent } from "react";
import { setNewPassword, startPasswordReset, verifyResetOtp } from "../../actions";
import { TurnstileField, useCaptcha } from "@/components/auth/TurnstileField";
import { AuthCard, AuthScene } from "@/components/auth/AuthScene";
import { Field, PasswordField, SubmitButton, codePillClass, pillClass, resendClass } from "@/components/auth/pill";
import { BackToSignIn, FormError, SuccessBanner, passwordProblem, useResendTimer } from "@/components/auth/ui";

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
    <AuthScene>
      <main className="relative z-10 mx-auto flex w-full max-w-[420px] flex-1 flex-col gap-6 lg:my-auto lg:max-w-[440px] lg:flex-none">
        <AuthCard>
          <h1 className="text-[28px] font-bold leading-[1.1] tracking-tight text-[#1e2e27]">Reset password</h1>
          <p className="mb-6 mt-2 text-[13px] font-medium leading-[1.45] text-[#3b4b43] lg:text-[14px]">
            Get a code on your verified email or on WhatsApp to set a new password.
          </p>

          {step === "account" && (
            <form onSubmit={sendCode} className="flex flex-col gap-5">
              <Field htmlFor="fp-account" icon="mail" label="Registered Email or Mobile Number">
                <input
                  id="fp-account"
                  type="text"
                  autoComplete="username"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="you@example.com or 98765 43210"
                  className={pillClass}
                />
              </Field>
              <TurnstileField {...captcha.field} />
              <FormError message={error} />
              <SubmitButton pending={pending || !captcha.ready}>Send Code</SubmitButton>
            </form>
          )}

          {step === "code" && (
            <form onSubmit={verifyCode} className="flex flex-col gap-5">
              <div className="flex items-center justify-between gap-3 rounded-full bg-cream-track px-4 py-2.5">
                <span className="truncate text-[12px] text-ink/80">
                  {byEmail ? `Code sent to ${identifier}` : `Code sent on WhatsApp to ${identifier}`}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setCode("");
                    setError(null);
                    setStep("account");
                  }}
                  className={resendClass}
                >
                  Change
                </button>
              </div>
              <Field htmlFor="fp-otp" icon="password" label={`Enter ${byEmail ? 6 : 4}-digit code`}>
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
                  className={codePillClass}
                />
                <div className="mt-2 flex items-center justify-between gap-3">
                  <span className="text-[11.5px] leading-snug tabular-nums text-ink/70">
                    {timer.left > 0 ? `Resend in ${timer.clock}` : "Didn't get the code?"}
                  </span>
                  <button
                    type="button"
                    onClick={() => sendCode()}
                    disabled={timer.left > 0 || pending || !captcha.ready}
                    className={resendClass}
                  >
                    Resend Code
                  </button>
                </div>
              </Field>
              {/* Only once a resend is offered: a new code needs a new check. */}
              {timer.left === 0 && <TurnstileField {...captcha.field} />}
              <FormError message={error} />
              <SubmitButton pending={pending}>Verify Code</SubmitButton>
            </form>
          )}

          {step === "password" && (
            <form onSubmit={resetPassword} className="flex flex-col gap-5">
              <SuccessBanner>Code verified</SuccessBanner>
              <Field htmlFor="fp-new-pw" icon="lock" label="New Password">
                <PasswordField
                  id="fp-new-pw"
                  autoComplete="new-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
                />
              </Field>
              <Field htmlFor="fp-confirm-pw" icon="lock" label="Confirm New Password">
                <PasswordField
                  id="fp-confirm-pw"
                  autoComplete="new-password"
                  required
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  placeholder="Re-enter new password"
                />
              </Field>
              <FormError message={error} />
              <SubmitButton pending={pending}>Reset Password</SubmitButton>
            </form>
          )}
        </AuthCard>
        <BackToSignIn />
      </main>
    </AuthScene>
  );
}
