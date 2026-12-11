"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { signIn, startSignup } from "../actions";
import { TurnstileField, useCaptcha } from "@/components/auth/TurnstileField";
import {
  AuthCard,
  AuthHeader,
  FormError,
  Icon,
  PasswordInput,
  PrimaryButton,
  bareInputClass,
  inputClass,
  inputGroupClass,
  labelClass,
} from "@/components/auth/ui";

type Tab = "signin" | "signup";

/** 0a. Sign In / Sign Up tabs with the platform guide video. */
export function AuthForms({
  initialTab,
  guideEmbedUrl,
}: {
  initialTab: Tab;
  guideEmbedUrl: string | null;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);

  return (
    <AuthCard>
      <AuthHeader
        brand
        icon="eco"
        title="Welcome to Cannalogic"
        subtitle="Create a free account to browse all courses & materials"
      />

      <GuideVideo embedUrl={guideEmbedUrl} />

      <div
        role="tablist"
        aria-label="Authentication mode"
        className="grid grid-cols-2 gap-gutter-xs rounded-full bg-surface-container p-gutter-xs"
      >
        {(
          [
            ["signin", "Sign In"],
            ["signup", "Sign Up"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={`rounded-full px-gutter-md py-gutter-sm text-center transition-colors duration-state-change ease-state-change ${
              tab === value ? "bg-surface text-on-surface" : "text-on-surface-variant"
            }`}
          >
            <span className="font-label text-label-lg">{label}</span>
          </button>
        ))}
      </div>

      {tab === "signin" ? <SignInPanel /> : <SignUpPanel />}
    </AuthCard>
  );
}

/**
 * "How I can make use of this platform". Shows the thumbnail; the signed
 * embed (made on the server) is only loaded once the visitor presses play, so
 * the auth page does not pull in the player by default. Without an embed URL
 * the thumbnail stays as a plain card.
 */
function GuideVideo({ embedUrl }: { embedUrl: string | null }) {
  const [playing, setPlaying] = useState(false);

  return (
    <section className="overflow-hidden rounded-md border border-outline-variant bg-surface-container-low">
      <div className="relative aspect-video bg-on-surface">
        {playing && embedUrl ? (
          <iframe
            src={`${embedUrl}&autoplay=true`}
            title="How I can make use of this platform"
            allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
            className="absolute inset-0 h-full w-full border-0"
          />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-gutter-xs bg-on-surface/35 p-gutter-sm text-center">
            {embedUrl ? (
              <button
                type="button"
                aria-label="Play the platform guide"
                onClick={() => setPlaying(true)}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-surface text-primary shadow-sm md:h-12 md:w-12"
              >
                <Icon name="play_arrow" filled className="text-headline-md" />
              </button>
            ) : (
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-surface text-primary shadow-sm md:h-12 md:w-12">
                <Icon name="play_arrow" filled className="text-headline-md" />
              </span>
            )}
            <span className="rounded-full bg-on-surface/80 px-gutter-sm py-0.5 font-label text-label-md text-surface">
              Platform Guide
            </span>
          </div>
        )}
      </div>
      <div className="flex items-center justify-between gap-gutter-xs px-gutter-sm py-gutter-xs">
        <p className="font-label text-label-md text-on-surface">
          How I can make use of this platform
        </p>
        <span className="shrink-0 font-label text-label-sm text-primary">Watch</span>
      </div>
    </section>
  );
}

function SignInPanel() {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const captcha = useCaptcha();

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      // On success the action redirects (Discover, admin, or 0d).
      const result = await signIn({ identifier, password, captchaToken: captcha.token });
      captcha.reset();
      if (!result.ok) setError(result.error);
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-gutter-md">
      <div className="flex flex-col gap-gutter-xs">
        <label htmlFor="signin-identifier" className={labelClass}>
          Email or Mobile Number
        </label>
        <input
          id="signin-identifier"
          type="text"
          autoComplete="username"
          required
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          placeholder="you@example.com or 98765 43210"
          className={inputClass}
        />
        <p className="font-body text-body-sm text-on-surface-variant">
          One sign in for both Learner and Partner accounts.
        </p>
      </div>

      <div className="flex flex-col gap-gutter-xs">
        <div className="flex items-center justify-between">
          <label htmlFor="signin-password" className={labelClass}>
            Password
          </label>
          <Link
            href="/auth/forgot"
            className="font-label text-label-md text-primary hover:underline"
          >
            Forgot password?
          </Link>
        </div>
        <PasswordInput
          id="signin-password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>

      <FormError message={error} />
      <TurnstileField {...captcha.field} />

      <PrimaryButton type="submit" disabled={pending} className="mt-gutter-xs">
        Sign In
      </PrimaryButton>
    </form>
  );
}

function SignUpPanel() {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const captcha = useCaptcha();

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await startSignup({ phone, email, captchaToken: captcha.token });
      captcha.reset();
      if (!result.ok) return setError(result.error);
      const params = new URLSearchParams({ email: email.trim().toLowerCase() });
      if (!result.whatsappSent) params.set("wa", "failed");
      router.push(`/auth/verify?${params}`);
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-gutter-md">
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
            onChange={(e) => setPhone(e.target.value)}
            placeholder="98765 43210"
            className={`${bareInputClass} tabular-nums`}
          />
        </div>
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
          We&apos;ll send a code to your email and a code on WhatsApp to your mobile.
        </p>
      </div>

      <FormError message={error} />
      <TurnstileField {...captcha.field} />

      <PrimaryButton type="submit" disabled={pending}>
        Send Verification Code
      </PrimaryButton>
    </form>
  );
}
