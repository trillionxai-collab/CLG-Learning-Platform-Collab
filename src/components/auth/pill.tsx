"use client";

import { useState, type ComponentProps, type ReactNode } from "react";
import { Icon } from "@/components/auth/ui";

/** The round fields and the outlined button of the Sign In page, shared with Sign Up and Reset password. */

export const labelClass = "text-[13px] font-bold text-ink lg:text-[13.5px]";
export const pillClass =
  "w-full rounded-full border-[1.25px] border-[#d5d0c1] bg-white/70 px-4 py-3 text-[13.5px] text-ink outline-none placeholder:text-[#8c8a80] focus:border-forest focus:ring-2 focus:ring-forest/15 lg:text-[14px]";
export const hintClass = "mt-2 text-[11.5px] leading-snug text-ink/70";

export const resendClass =
  "shrink-0 text-[11.5px] font-bold text-forest hover:underline disabled:text-ink/60 disabled:no-underline lg:text-[12px]";
/** Centred, wide digits for a code. */
export const codePillClass = `${pillClass} text-center font-mono tracking-widest tabular-nums`;

export function Field({ htmlFor, icon, label, aside, children }: { htmlFor: string; icon: string; label: string; aside?: ReactNode; children: ReactNode }) {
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

export function PasswordField(props: Omit<ComponentProps<"input">, "type">) {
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

export function SubmitButton({ pending, children }: { pending: boolean; children: ReactNode }) {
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
