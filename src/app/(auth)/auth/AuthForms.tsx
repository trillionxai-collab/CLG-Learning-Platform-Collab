"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus_Jakarta_Sans } from "next/font/google";
import { useState, useTransition, type ComponentProps, type FormEvent, type ReactNode } from "react";
import { signIn, startSignup } from "../actions";
import { TurnstileField, useCaptcha } from "@/components/auth/TurnstileField";
import { FormError, Icon } from "@/components/auth/ui";

const jakarta = Plus_Jakarta_Sans({ weight: ["400", "500", "600", "700", "800"], subsets: ["latin"] });

type Tab = "signin" | "signup";

const labelClass = "text-[13px] font-bold text-ink lg:text-[13.5px]";
const pillClass =
  "w-full rounded-full border-[1.25px] border-[#d5d0c1] bg-white/70 px-4 py-3 text-[13.5px] text-ink outline-none placeholder:text-[#8c8a80] focus:border-forest focus:ring-2 focus:ring-forest/15 lg:text-[14px]";
const hintClass = "mt-2 text-[11.5px] leading-snug text-ink/70";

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
    <div
      className={`${jakarta.className} relative flex min-h-screen w-full flex-col overflow-hidden bg-cream px-5 pb-8 pt-6 text-ink lg:px-12 lg:pt-10`}
    >
      <Image
        src="/auth/bottom.png"
        alt=""
        width={837}
        height={274}
        aria-hidden="true"
        loading="eager"
        className="pointer-events-none absolute bottom-0 left-0 z-0 h-auto w-full select-none lg:h-[240px] lg:object-cover lg:object-top"
      />

      <header className="relative z-10 mb-5 mt-2 flex justify-center lg:mb-6 lg:mt-0">
        <Image
          src="/logo-square.svg"
          alt="Cannalogic"
          width={617}
          height={400}
          priority
          className="h-auto w-32 lg:w-40"
        />
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-[420px] flex-1 flex-col lg:my-auto lg:grid lg:max-w-[1040px] lg:flex-none lg:grid-cols-2 lg:items-center lg:gap-12">
        <div className="mb-6 flex flex-col gap-4 lg:mb-0 lg:gap-7">
          <Hero />
          <GuideVideo embedUrl={guideEmbedUrl} />
        </div>

        <div className="w-full lg:max-w-[440px] lg:justify-self-end lg:rounded-3xl lg:border lg:border-cream-line lg:bg-cream-card/95 lg:p-8 lg:shadow-[0_12px_36px_rgba(11,59,48,0.08)]">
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

          {tab === "signin" ? <SignInPanel /> : <SignUpPanel />}

          <p className="mt-6 hidden border-t border-cream-line pt-4 text-center text-[11.5px] leading-snug text-[#3d4b44] lg:block">
            <LegalText />
          </p>
        </div>
      </main>

      <footer className="relative z-10 mt-6 flex items-center gap-3 pb-1 pt-2 lg:hidden">
        <span className="h-px flex-1 bg-[#d5d0c3]" />
        <p className="text-center text-[11px] leading-snug text-[#3d4b44]">
          <LegalText />
        </p>
        <span className="h-px flex-1 bg-[#d5d0c3]" />
      </footer>
    </div>
  );
}

function LegalText() {
  return (
    <>
      By continuing, you agree to Cannalogic&apos;s{" "}
      <Link href="/terms" className="font-semibold text-forest underline">Terms</Link> &amp;{" "}
      <Link href="/privacy" className="font-semibold text-forest underline">Privacy Policy</Link>.
    </>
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

function Field({ htmlFor, icon, label, aside, children }: { htmlFor: string; icon: string; label: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Icon name={icon} filled className="text-[18px] text-forest" />
          <label htmlFor={htmlFor} className={labelClass}>
            {label}
          </label>
        </div>
        {aside}
      </div>
      {children}
    </div>
  );
}

function PasswordField(props: Omit<ComponentProps<"input">, "type">) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input {...props} type={visible ? "text" : "password"} className={`${pillClass} pr-11`} />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? "Hide password" : "Show password"}
        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-ink hover:text-forest"
      >
        <Icon name={visible ? "visibility_off" : "visibility"} className="text-[20px]" />
      </button>
    </div>
  );
}

function SubmitButton({ pending, children }: { pending: boolean; children: ReactNode }) {
  return (
    <button
      type="submit"
      disabled={pending}
      className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-full border-2 border-forest bg-cream px-6 py-3 text-[15px] font-bold text-forest transition-colors duration-150 hover:bg-forest/5 disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span>{children}</span>
      <Icon name="arrow_forward" className="text-[18px]" />
    </button>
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
      <TurnstileField {...captcha.field} />

      <SubmitButton pending={pending}>Sign In</SubmitButton>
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
    <form onSubmit={submit} className="flex flex-col gap-5">
      <Field htmlFor="signup-phone" icon="smartphone" label="Mobile Number">
        <div className="flex items-center rounded-full border-[1.25px] border-[#d5d0c1] bg-white/70 focus-within:border-forest focus-within:ring-2 focus-within:ring-forest/15">
          <span className="border-r border-[#d5d0c1] py-3 pl-4 pr-3 text-[13.5px] text-ink/70 tabular-nums lg:text-[14px]">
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
            className="w-full min-w-0 rounded-full border-0 bg-transparent px-3 py-3 text-[13.5px] tabular-nums text-ink outline-none placeholder:text-[#8c8a80] lg:text-[14px]"
          />
        </div>
      </Field>

      <Field htmlFor="signup-email" icon="mail" label="Email Address">
        <input
          id="signup-email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          className={pillClass}
        />
        <p className={hintClass}>
          We&apos;ll send a code to your email and a code on WhatsApp to your mobile.
        </p>
      </Field>

      <FormError message={error} />
      <TurnstileField {...captcha.field} />

      <SubmitButton pending={pending}>Send Verification Code</SubmitButton>
    </form>
  );
}
