"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";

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
    <div className="flex items-center justify-center gap-gutter-xs rounded-full bg-success-container p-gutter-sm text-on-success-container">
      <Icon name="check_circle" className="text-title-sm" />
      <span className="text-[13px] font-semibold">{children}</span>
    </div>
  );
}

export function BackToSignIn() {
  return (
    <Link
      href="/auth?tab=login"
      className="mx-auto flex w-fit items-center gap-2 text-[13px] font-bold text-forest hover:underline lg:text-[13.5px]"
    >
      <Icon name="arrow_back" className="text-[18px]" />
      <span>Back to Login</span>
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
