"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";

/** Copies the current lesson URL. */
export function ShareButton() {
  const [copied, setCopied] = useState(false);

  async function share() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked (insecure context or permission): nothing to do.
    }
  }

  return (
    <button
      type="button"
      onClick={share}
      className="inline-flex items-center gap-gutter-xs rounded-full bg-surface-container px-gutter-md py-gutter-xs font-label text-label-lg text-on-surface hover:bg-surface-container-high"
    >
      <Icon name={copied ? "check" : "share"} className="text-title-md" />
      <span aria-live="polite">{copied ? "Link copied" : "Share"}</span>
    </button>
  );
}
