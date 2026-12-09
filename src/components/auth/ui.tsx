"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type ComponentProps, type ReactNode } from "react";

/**
 * Building blocks shared by the auth screens (0a–0d), copied from the Stitch
 * markup. Desktop: a centred 420px card; mobile: full width.
 */

export function AuthCard({ children }: { children: ReactNode }) {
  return (
    <main className="flex w-full max-w-[420px] flex-col gap-gutter-lg rounded-lg border border-outline-variant bg-surface p-gutter-lg shadow-sm md:p-gutter-xl">
      {children}
    </main>
  );
}

export function AuthHeader({
  icon,
  step,
  title,
  subtitle,
  brand = false,
}: {
  icon: string;
  step?: string;
  title: string;
  subtitle: ReactNode;
  brand?: boolean;
}) {
  return (
    <header className="flex flex-col items-center gap-gutter-sm text-center">
      {brand ? (
        <Image src="/logo-square.svg" alt="Cannalogic" width={617} height={400} priority className="h-auto w-40 md:w-48" />
      ) : (
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary-container text-on-primary-container md:h-14 md:w-14">
          <Icon name={icon} className="text-headline-md md:text-headline-lg" />
        </div>
      )}
      <div className="flex flex-col gap-gutter-xs">
        {step && <span className="font-label text-label-md text-primary">{step}</span>}
        <h1 className="font-headline text-headline-md text-on-surface md:text-headline-lg">
          {title}
        </h1>
        <p className="text-pretty font-body text-body-sm text-on-surface-variant md:text-body-md">
          {subtitle}
        </p>
      </div>
    </header>
  );
}

export function Icon({
  name,
  className = "",
  filled = false,
}: {
  name: string;
  className?: string;
  filled?: boolean;
}) {
  return (
    <span
      className={`material-symbols-outlined ${className}`}
      style={filled ? { fontVariationSettings: "'FILL' 1" } : undefined}
      aria-hidden="true"
    >
      {name}
    </span>
  );
}

export const labelClass = "font-label text-label-lg text-on-surface";

export const inputClass =
  "w-full rounded-md border border-outline-variant bg-surface-container-low px-gutter-md py-gutter-sm font-body text-body-md text-on-surface outline-none focus:border-primary focus:bg-surface";

export const codeInputClass =
  "w-full min-w-0 rounded-md border border-outline-variant bg-surface-container-low px-gutter-md py-gutter-sm text-center font-mono text-title-md tracking-widest text-on-surface tabular-nums outline-none focus:border-primary focus:bg-surface";

/** Bordered row holding a bare input plus a prefix or a trailing button. */
export const inputGroupClass =
  "flex items-center rounded-md border border-outline-variant bg-surface-container-low focus-within:border-primary focus-within:bg-surface";

export const bareInputClass =
  "w-full border-0 bg-transparent px-gutter-md py-gutter-sm font-body text-body-md text-on-surface outline-none";

export function PasswordInput(props: Omit<ComponentProps<"input">, "type">) {
  const [visible, setVisible] = useState(false);
  return (
    <div className={inputGroupClass}>
      <input {...props} type={visible ? "text" : "password"} className={bareInputClass} />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? "Hide password" : "Show password"}
        className="px-gutter-md text-on-surface-variant hover:text-on-surface"
      >
        <Icon name={visible ? "visibility_off" : "visibility"} className="text-title-md" />
      </button>
    </div>
  );
}

export function PrimaryButton({
  children,
  className = "",
  ...props
}: ComponentProps<"button">) {
  return (
    <button
      {...props}
      className={`block w-full rounded-full bg-primary px-gutter-md py-gutter-sm text-center text-on-primary transition-colors duration-state-change ease-state-change hover:bg-on-primary-container disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
    >
      <span className="font-label text-label-lg">{children}</span>
    </button>
  );
}

export function FormError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="rounded-md bg-error-container p-gutter-sm font-body text-body-sm text-on-error-container"
    >
      {message}
    </p>
  );
}

export function SuccessBanner({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center justify-center gap-gutter-xs rounded-md bg-success-container p-gutter-sm text-on-success-container">
      <Icon name="check_circle" className="text-title-sm" />
      <span className="font-label text-label-md">{children}</span>
    </div>
  );
}

export function BackToSignIn() {
  return (
    <Link href="/auth" className="flex items-center gap-gutter-xs text-primary hover:underline">
      <Icon name="arrow_back" className="text-title-sm" />
      <span className="font-label text-label-lg">Back to Sign In</span>
    </Link>
  );
}

/** Seconds left before a code can be resent; `restart()` starts a new wait. */
export function useResendTimer(seconds = 30) {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    if (left <= 0) return;
    const id = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [left]);
  return {
    left,
    clock: `00:${String(left).padStart(2, "0")}`,
    restart: () => setLeft(seconds),
  };
}

/** The password rules shown on 0b and 0d; null when both pass. */
export function passwordProblem(password: string, confirm: string): string | null {
  if (password.length < 8) return "At least 8 characters";
  if (password !== confirm) return "Passwords do not match";
  return null;
}
