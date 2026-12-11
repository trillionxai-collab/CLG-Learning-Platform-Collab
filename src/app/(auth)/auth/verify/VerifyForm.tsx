"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { resendCode, resendPhoneCode, verifyEmailOtp, verifyPhoneOtp, type ActionResult } from "../../actions";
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

/** The server waits 60 s between WhatsApp codes. */
const WHATSAPP_RESEND_SECONDS = 60;

/** 0c. Both codes must be verified before Continue: WhatsApp (4 digits) and email (6). */
export function VerifyForm({
  email,
  phone,
  whatsappSent,
}: {
  email: string;
  phone: string;
  whatsappSent: boolean;
}) {
  const router = useRouter();
  const [phoneVerified, setPhoneVerified] = useState(false);
  const [emailVerified, setEmailVerified] = useState(false);
  const captcha = useCaptcha();

  return (
    <>
      <AuthCard>
        <AuthHeader
          icon="verified_user"
          step="Step 2 of 3 • Verify"
          title="Verify your mobile and email"
          subtitle="Enter the 4-digit code sent on WhatsApp and the 6-digit code sent to your email."
        />

        <div className="flex flex-col gap-gutter-lg">
          <CodeSection
            id="signup-phone-otp"
            label="WhatsApp Verification Code"
            target={`WhatsApp to ${phone}`}
            length={4}
            resendSeconds={WHATSAPP_RESEND_SECONDS}
            initialNotice={whatsappSent ? null : "We couldn't send the WhatsApp code. Resend it when the timer ends."}
            verified={phoneVerified}
            onVerified={() => setPhoneVerified(true)}
            verify={(code) => verifyPhoneOtp({ code })}
            resend={() => resendPhoneCode()}
          />

          <CodeSection
            id="signup-email-otp"
            label="Email Verification Code"
            target={`Email to ${email}`}
            length={6}
            verified={emailVerified}
            onVerified={() => setEmailVerified(true)}
            verify={(token) => verifyEmailOtp({ email, token })}
            resend={async () => {
              const result = await resendCode({ email, captchaToken: captcha.token });
              captcha.reset();
              return result;
            }}
          />

          {!emailVerified && <TurnstileField {...captcha.field} />}

          <PrimaryButton
            type="button"
            disabled={!phoneVerified || !emailVerified}
            onClick={() => router.push("/auth/complete")}
          >
            Continue
          </PrimaryButton>
        </div>
      </AuthCard>
      <BackToSignIn />
    </>
  );
}

function CodeSection({
  id,
  label,
  target,
  length,
  resendSeconds,
  initialNotice = null,
  verified,
  onVerified,
  verify,
  resend,
}: {
  id: string;
  label: string;
  target: string;
  length: number;
  resendSeconds?: number;
  initialNotice?: string | null;
  verified: boolean;
  onVerified: () => void;
  verify: (code: string) => Promise<ActionResult>;
  resend: () => Promise<ActionResult>;
}) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(initialNotice);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const timer = useResendTimer(resendSeconds);

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await verify(code);
      if (!result.ok) return setError(result.error);
      onVerified();
    });
  }

  function sendAgain() {
    setError(null);
    startTransition(async () => {
      const result = await resend();
      if (!result.ok) return setError(result.error);
      timer.restart();
      setNotice("New code sent");
    });
  }

  let status: string;
  if (verified) status = "Verified & saved";
  else if (timer.left > 0) status = notice ? `${notice} • ${timer.clock}` : `Resend in ${timer.clock}`;
  else status = "Didn't get the code?";

  return (
    <form onSubmit={submit} className="flex flex-col gap-gutter-xs">
      <div className="flex items-center justify-between gap-gutter-xs rounded-md bg-surface-container-low p-gutter-sm">
        <span className="truncate font-body text-body-sm text-on-surface-variant">{target}</span>
        <div className="flex shrink-0 items-center gap-gutter-xs">
          {verified && (
            <span className="rounded-full bg-success-container px-gutter-xs py-0.5 font-label text-label-sm text-on-success-container">
              Verified
            </span>
          )}
          <Link href="/auth?tab=signup" className="font-label text-label-md text-primary hover:underline">
            Change
          </Link>
        </div>
      </div>

      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <div className="flex items-center gap-gutter-xs">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={length}
          required
          disabled={verified}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          placeholder={Array(length).fill("•").join(" ")}
          className={`${codeInputClass} flex-1`}
        />
        <button
          type="submit"
          aria-label={`Verify ${label}`}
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
        <span className="font-body text-body-sm text-on-surface-variant tabular-nums">{status}</span>
        {!verified && (
          <button
            type="button"
            onClick={sendAgain}
            disabled={timer.left > 0 || pending}
            className="font-label text-label-md text-primary hover:underline disabled:text-on-surface-variant disabled:no-underline"
          >
            Resend Code
          </button>
        )}
      </div>
      <FormError message={error} />
    </form>
  );
}
