import Link from "next/link";
import type { ComponentProps } from "react";
import { LinkPending } from "./LinkPending";

/** A link that reacts the moment it is tapped: pressed (`tap`), then shaded until the next page starts to show. */
export function TapLink({ className = "", children, ...props }: ComponentProps<typeof Link>) {
  return (
    <Link {...props} className={`tap ${className}`}>
      {children}
      <LinkPending />
    </Link>
  );
}
