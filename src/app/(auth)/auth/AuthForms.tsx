"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, useTransition, type FormEvent } from "react";
import { signIn } from "../actions";
import { SignUpForm } from "./SignUpForm";
import { AuthCard, AuthScene } from "@/components/auth/AuthScene";
import { Field, PasswordField, SubmitButton, hintClass, pillClass } from "@/components/auth/pill";
import { FormError, Icon } from "@/components/auth/ui";

type Tab = "signin" | "signup";

/** 0a. Sign In / Sign Up (Stitch "Sign In Variant B"): one layout, two columns from lg up. */
export function AuthForms({
  initialTab,
  guideEmbedUrl,
}: {
  initialTab: Tab;
  guideEmbedUrl: string | null;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);

  return (
    <AuthScene>
      <main className="relative z-10 mx-auto flex w-full max-w-[420px] flex-1 flex-col lg:my-auto lg:grid lg:max-w-[1040px] lg:flex-none lg:grid-cols-2 lg:items-center lg:gap-12">
        <div className="mb-6 flex flex-col gap-4 lg:mb-0 lg:gap-7">
          <Hero />
          <GuideVideo embedUrl={guideEmbedUrl} />
        </div>

        <AuthCard className="lg:justify-self-end">
          <div
            role="tablist"
            aria-label="Authentication mode"
            className="mb-6 grid grid-cols-2 rounded-full border border-[#dcd7c7] bg-cream-track p-0.5"
          >
            {(
              [
                ["signin", "Sign In", "person"],
                ["signup", "Sign Up", "person_add"],
              ] as const
            ).map(([value, label, icon]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={tab === value}
                onClick={() => setTab(value)}
                className={`flex items-center justify-center gap-2 rounded-full px-4 py-2.5 text-[13.5px] font-semibold transition-colors duration-150 lg:text-[14px] ${
                  tab === value ? "bg-forest text-white" : "text-ink hover:text-forest"
                }`}
              >
                <Icon name={icon} filled className="text-[17px]" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {tab === "signin" ? <SignInPanel /> : <SignUpForm />}
        </AuthCard>
      </main>
    </AuthScene>
  );
}

function Hero() {
  return (
    <section className="relative flex items-center justify-between">
      <div className="z-10 w-[60%] lg:w-auto lg:flex-1">
        <h1 className="text-[28px] font-bold leading-[1.06] tracking-tight text-[#1e2e27] lg:text-[36px]">
          Welcome to
          <br />
          <span className="inline-block text-[34px] font-extrabold text-forest lg:text-[44px]">
            Cannalogic
          </span>
        </h1>
        <svg viewBox="0 0 150 10" className="mt-1 h-2.5 w-40 text-forest lg:mt-1.5 lg:h-3 lg:w-52" fill="none" aria-hidden="true">
          <path d="M2 7 C48 2 102 2 148 5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
        <p className="mt-2 text-[11.5px] font-medium leading-[1.35] text-[#3b4b43] lg:mt-3 lg:max-w-[300px] lg:text-[14px] lg:leading-[1.45]">
          Create a free account to browse all courses &amp; materials
        </p>
      </div>
      <div className="-mr-4 flex w-[43%] justify-end lg:mr-0 lg:w-[185px] lg:shrink-0">
        <Image
          src="/auth/flask.png"
          alt="Botanical science flask"
          width={378}
          height={303}
          className="h-auto w-full object-contain"
        />
      </div>
    </section>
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
  const thumbnail = (
    <Image
      src="/auth/guide.jpg"
      alt="Platform Guide"
      width={723}
      height={253}
      className="block h-auto w-full object-cover"
    />
  );

  return (
    <section className="relative">
      <svg viewBox="0 0 24 24" className="-ml-1 mb-0.5 h-4 w-4 text-forest lg:-ml-1.5 lg:mb-1 lg:h-5 lg:w-5" fill="none" aria-hidden="true">
        <line x1="12" y1="3" x2="13" y2="11" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <line x1="4" y1="8" x2="10" y2="13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <line x1="2" y1="16" x2="9" y2="17" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>

      <div className="overflow-hidden rounded-2xl border border-cream-line bg-cream-card p-0.5 shadow-[0_6px_18px_rgba(11,59,48,0.10)] lg:p-[3px] lg:shadow-[0_8px_24px_rgba(11,59,48,0.10)]">
        <div className="overflow-hidden rounded-t-[14px]">
          {playing && embedUrl ? (
            <iframe
              src={`${embedUrl}&autoplay=true`}
              title="How I can make use of this platform"
              allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture"
              allowFullScreen
              className="block aspect-video w-full border-0"
            />
          ) : embedUrl ? (
            <button
              type="button"
              aria-label="Play the platform guide"
              onClick={() => setPlaying(true)}
              className="block w-full focus-visible:outline-2 focus-visible:outline-forest"
            >
              {thumbnail}
            </button>
          ) : (
            thumbnail
          )}
        </div>
        <div className="flex items-center justify-between gap-2 bg-cream-card px-3.5 py-2.5 lg:gap-3 lg:px-4 lg:py-3">
          <div className="flex min-w-0 items-center gap-2 lg:gap-2.5">
            <Icon name="menu_book" className="shrink-0 text-[16px] text-forest lg:text-[18px]" />
            <span className="truncate text-[11.5px] font-medium text-[#1f2f27] lg:text-[13px]">
              How I can make use of this platform
            </span>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 text-[11.5px] font-bold text-forest lg:text-[13px]">
            Watch
            <Icon name="arrow_forward" className="text-[14px] lg:text-[16px]" />
          </span>
        </div>
      </div>
    </section>
  );
}

function SignInPanel() {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      // On success the action redirects (Discover or admin).
      const result = await signIn({ identifier, password });
      if (!result.ok) setError(result.error);
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <Field htmlFor="signin-identifier" icon="mail" label="Email or Mobile Number">
        <input
          id="signin-identifier"
          type="text"
          autoComplete="username"
          required
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          placeholder="you@example.com or 98765 43210"
          className={pillClass}
        />
        <p className={hintClass}>One sign in for both Learner and Partner accounts.</p>
      </Field>

      <Field
        htmlFor="signin-password"
        icon="lock"
        label="Password"
        aside={
          <Link href="/auth/forgot" className="text-[11.5px] font-bold text-forest hover:underline lg:text-[12px]">
            Forgot password?
          </Link>
        }
      >
        <PasswordField
          id="signin-password"
          autoComplete="current-password"
          required
          placeholder="Enter your password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </Field>

      <FormError message={error} />

      <SubmitButton pending={pending}>Sign In</SubmitButton>
    </form>
  );
}
