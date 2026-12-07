import type { ReactNode } from "react";

const tones = {
  neutral: "bg-surface-container text-on-surface-variant",
  success: "bg-success-container text-on-success-container",
} as const;

/** Small pill label, e.g. "Free Preview" or "Locked". */
export function Badge({
  tone = "neutral",
  className = "",
  children,
}: {
  tone?: keyof typeof tones;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-gutter-sm py-0.5 font-label text-label-md ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
