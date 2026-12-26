"use client";

import { useLinkStatus } from "next/link";

/**
 * A soft shade over its link while the next page is on its way. Always there
 * at the same size, only its opacity changes, so nothing moves. It covers the
 * nearest positioned parent (the `tap` class positions the link itself).
 */
export function LinkPending() {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden
      data-pending={pending}
      className={`pointer-events-none absolute inset-0 rounded-[inherit] bg-current transition-opacity duration-state-change ${
        pending ? "opacity-15" : "opacity-0"
      }`}
    />
  );
}
