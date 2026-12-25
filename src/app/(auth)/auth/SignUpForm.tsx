"use client";

import { useState, useTransition, type FormEvent } from "react";
import { completeSignup, resendPhoneCode, startSignup } from "../actions";
import { TurnstileField, useCaptcha } from "@/components/auth/TurnstileField";
import {
  FormError,
  PasswordInput,
  PrimaryButton,
  bareInputClass,
  codeInputClass,
  inputClass,
  inputGroupClass,
  labelClass,
  useResendTimer,
} from "@/components/auth/ui";
import { formatIndianMobile, normalizeIndianMobile } from "@/lib/phone";

/** The server waits 60 s between WhatsApp codes. */
const WHATSAPP_RESEND_SECONDS = 60;
const MIN_PASSWORD = 8;
const WHATSAPP_FAILED = "We couldn't send the WhatsApp code. Resend it when the timer ends.";

type Step = "details" | "mobile" | "code";

/**
 * Sign Up tab. One page, three steps that reveal one after another:
 * name + email + password → Continue; mobile → Send Verification; WhatsApp
 * code → Verify & Create Account. Nothing is saved until the last step.
 * Editing the mobile after a code was sent goes back to the mobile step.
 */
export function SignUpForm() {
  const [step, setStep] = useState<Step>("details");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const timer = useResendTimer(WHATSAPP_RESEND_SECONDS);
  const captcha = useCaptcha();

  /** The first problem with name, email and password, or null. */
  function detailsProblem(): string | null {
    if (!fullName.trim()) return "Enter your full name.";
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return "Enter a valid email address.";
    if (password.length < MIN_PASSWORD) return "At least 8 characters";
    return null;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const problem = detailsProblem();
    if (problem) return setError(problem);

    if (step === "details") return setStep("mobile");

    if (step === "mobile") {
      startTransition(async () => {
        const result = await startSignup({ fullName, email, phone, captchaToken: captcha.token });
        captcha.reset();
        if (!result.ok) return setError(result.error);
        setNotice(result.whatsappSent ? null : WHATSAPP_FAILED);
        timer.restart();
        setStep("code");
      });
      return;
    }

    startTransition(async () => {
      // On success the action redirects to Discover.
      const result = await completeSignup({ fullName, email, password, phone, code });
      if (!result.ok) setError(result.error);
    });
  }

  function resend() {
    setError(null);
    startTransition(async () => {
      const result = await resendPhoneCode({ phone });
      if (!result.ok) return setError(result.error);
      setNotice("New code sent");
      timer.restart();
    });
  }

  function changePhone(value: string) {
    setPhone(value);
    if (step === "code") {
      setStep("mobile");
      setCode("");
      setNotice(null);
    }
  }

  const shownPhone = formatIndianMobile(normalizeIndianMobile(phone) ?? phone);
  const buttonLabel =
    step === "details" ? "Continue" : step === "mobile" ? "Send Verification" : "Verify & Create Account";

  return (
    <form onSubmit={submit} className="flex flex-col gap-gutter-md">
      <div className="flex flex-col gap-gutter-xs">
        <label htmlFor="signup-name" className={labelClass}>
          Full Name
        </label>
        <input
          id="signup-name"
          type="text"
          autoComplete="name"
          required
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="Anjali Sharma"
          className={inputClass}
        />
      </div>

      <div className="flex flex-col gap-gutter-xs">
        <label htmlFor="signup-email" className={labelClass}>
          Email Address
        </label>
        <input
          id="signup-email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          className={inputClass}
        />
        <p className="font-body text-body-sm text-on-surface-variant">
          You can verify your email later in your profile.
        </p>
      </div>

      <div className="flex flex-col gap-gutter-xs">
        <label htmlFor="signup-password" className={labelClass}>
          Password
        </label>
        <PasswordInput
          id="signup-password"
          autoComplete="new-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="At least 8 characters"
        />
      </div>

      {step !== "details" && (
        <div className="flex flex-col gap-gutter-xs">
          <label htmlFor="signup-phone" className={labelClass}>
            Mobile Number
          </label>
          <div className={inputGroupClass}>
            <span className="border-r border-outline-variant px-gutter-md py-gutter-sm font-body text-body-md text-on-surface-variant tabular-nums">
              +91
            </span>
            <input
              id="signup-phone"
              type="tel"
              autoComplete="tel-national"
              required
              value={phone}
              onChange={(e) => changePhone(e.target.value)}
              placeholder="98765 43210"
              className={`${bareInputClass} tabular-nums`}
            />
          </div>
          {step === "mobile" && (
            <p className="font-body text-body-sm text-on-surface-variant">
              We&apos;ll send a 4-digit code on WhatsApp to confirm your number.
            </p>
          )}
        </div>
      )}

      {step === "code" && (
        <div className="flex flex-col gap-gutter-xs">
          <label htmlFor="signup-code" className={labelClass}>
            WhatsApp Verification Code
          </label>
          <input
            id="signup-code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={4}
            required
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            placeholder="• • • •"
            className={codeInputClass}
          />
          <div className="flex items-center justify-between pt-0.5">
            <span className="font-body text-body-sm text-on-surface-variant tabular-nums">
              {timer.left > 0
                ? `${notice ?? `WhatsApp to ${shownPhone}`} • Resend in ${timer.clock}`
                : "Didn't get the code?"}
            </span>
            <button
              type="button"
              onClick={resend}
              disabled={timer.left > 0 || pending}
              className="font-label text-label-md text-primary hover:underline disabled:text-on-surface-variant disabled:no-underline"
            >
              Resend Code
            </button>
          </div>
        </div>
      )}

      {step === "mobile" && <TurnstileField {...captcha.field} />}

      <FormError message={error} />
      {step === "code" && notice === WHATSAPP_FAILED && <FormError message={notice} />}

      <PrimaryButton type="submit" disabled={pending || (step === "mobile" && !captcha.ready)} className="mt-gutter-xs">
        {buttonLabel}
      </PrimaryButton>
    </form>
  );
}
