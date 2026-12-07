"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { resendCode, verifyEmailOtp } from "../../actions";
import { TurnstileField, useCaptcha } from "@/components/auth/TurnstileField";
import {
  AuthCard,
  AuthHeader,
  BackToSignIn,
  FormError,
  PrimaryButton,
  codeInputClass,
  labelClass,
  useResendTimer,
} from "@/components/auth/ui";

export function VerifyForm({ email }: { email: string }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const timer = useResendTimer();
  const captcha = useCaptcha();

  function verify(event: FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await verifyEmailOtp({ email, token: code });
      if (!result.ok) return setError(result.error);
      setVerified(true);
    });
  }

  function resend() {
    setError(null);
    startTransition(async () => {
      const result = await resendCode({ email, captchaToken: captcha.token });
      captcha.reset();
      if (!result.ok) return setError(result.error);
      timer.restart();
      setNotice("New code sent");
    });
  }

  let status: string;
  if (verified) status = "Email verified & saved";
  else if (timer.left > 0) status = notice ? `${notice} • ${timer.clock}` : `Resend in ${timer.clock}`;
  else status = "Didn't get the code?";

  return (
    <>
      <AuthCard>
        <AuthHeader
          icon="mail"
          step="Step 2 of 3 • Verify Email"
          title="Verify your email"
          subtitle="Enter the 6-digit code sent to your email address."
        />

        <form onSubmit={verify} className="flex flex-col gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <div className="flex items-center justify-between gap-gutter-xs rounded-md bg-surface-container-low p-gutter-sm">
              <span className="truncate font-body text-body-sm text-on-surface-variant">
                Email to {email}
              </span>
              <div className="flex shrink-0 items-center gap-gutter-xs">
                {verified && (
                  <span className="rounded-full bg-success-container px-gutter-xs py-0.5 font-label text-label-sm text-on-success-container">
                    Verified
                  </span>
                )}
                <Link
                  href="/auth?tab=signup"
                  className="font-label text-label-md text-primary hover:underline"
                >
                  Change
                </Link>
              </div>
            </div>

            <label htmlFor="signup-email-otp" className={labelClass}>
              Email Verification Code
            </label>
            <div className="flex items-center gap-gutter-xs">
              <input
                id="signup-email-otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                disabled={verified}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                placeholder="• • • • • •"
                className={`${codeInputClass} flex-1`}
              />
              <button
                type="submit"
                disabled={verified || pending}
                className={`shrink-0 rounded-md px-gutter-md py-gutter-sm transition-colors ${
                  verified
                    ? "bg-success-container text-on-success-container"
                    : "bg-primary text-on-primary hover:bg-on-primary-container"
                }`}
              >
                <span className="font-label text-label-md">{verified ? "Verified" : "Verify"}</span>
              </button>
            </div>
            <div className="flex items-center justify-between pt-0.5">
              <span className="font-body text-body-sm text-on-surface-variant tabular-nums">
                {status}
              </span>
              {!verified && (
                <button
                  type="button"
                  onClick={resend}
                  disabled={timer.left > 0 || pending}
                  className="font-label text-label-md text-primary hover:underline disabled:text-on-surface-variant disabled:no-underline"
                >
                  Resend Code
                </button>
              )}
            </div>
          </div>

          <FormError message={error} />
          {!verified && <TurnstileField {...captcha.field} />}

          <PrimaryButton
            type="button"
            disabled={!verified}
            onClick={() => router.push("/auth/complete")}
          >
            Continue
          </PrimaryButton>
        </form>
      </AuthCard>
      <BackToSignIn />
    </>
  );
}
