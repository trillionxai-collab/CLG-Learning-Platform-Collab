import Image from "next/image";
import Link from "next/link";
import { Plus_Jakarta_Sans } from "next/font/google";
import type { ReactNode } from "react";

const jakarta = Plus_Jakarta_Sans({ weight: ["400", "500", "600", "700", "800"], subsets: ["latin"] });

/** The page around Sign In, Sign Up and Reset password: cream, the logo on top, leaves at the bottom. */
export function AuthScene({ children }: { children: ReactNode }) {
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

      {children}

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

/** Holds a form: plain on phones, a card with the legal line from lg up. */
export function AuthCard({ className = "", children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={`w-full lg:max-w-[440px] lg:rounded-3xl lg:border lg:border-cream-line lg:bg-cream-card/95 lg:p-8 lg:shadow-[0_12px_36px_rgba(11,59,48,0.08)] ${className}`}
    >
      {children}
      <p className="mt-6 hidden border-t border-cream-line pt-4 text-center text-[11.5px] leading-snug text-[#3d4b44] lg:block">
        <LegalText />
      </p>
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
