import Link from "next/link";
import type { ReactNode } from "react";

/** Grey page with a centred card and the legal line, for 0b–0d (0a has its own look). */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-gutter-md bg-surface-container-low px-gutter-md py-gutter-lg md:px-gutter-lg md:py-gutter-xl">
      {children}
      <p className="px-gutter-md text-center font-body text-body-sm text-on-surface-variant">
        By continuing, you agree to Cannalogic&apos;s{" "}
        <Link href="/terms" className="hover:underline">Terms</Link> &amp;{" "}
        <Link href="/privacy" className="hover:underline">Privacy Policy</Link>.
      </p>
    </div>
  );
}
