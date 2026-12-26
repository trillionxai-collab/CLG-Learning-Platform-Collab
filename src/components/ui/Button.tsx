import type { ReactNode } from "react";
import { TapLink } from "./TapLink";

const base =
  "inline-flex items-center justify-center rounded-full px-gutter-md py-gutter-sm font-label text-label-lg transition-colors duration-state-change ease-state-change";

const variants = {
  primary: "bg-primary text-on-primary hover:bg-on-primary-container",
  secondary: "border border-outline-variant text-on-surface hover:bg-surface-container",
} as const;

/** Pill button rendered as a link. */
export function ButtonLink({
  href,
  variant = "primary",
  className = "",
  children,
}: {
  href: string;
  variant?: keyof typeof variants;
  className?: string;
  children: ReactNode;
}) {
  return (
    <TapLink href={href} className={`${base} ${variants[variant]} ${className}`}>
      {children}
    </TapLink>
  );
}
