"use client";

import { useState } from "react";
import { PillButton } from "@/components/ui/PillButton";

/** Shares this lesson's link through the device's own share menu, or copies it where there is none. */
export function ShareButton({ title }: { title: string }) {
  const [copied, setCopied] = useState(false);

  async function share() {
    const url = window.location.href;
    if (navigator.share) {
      // Closing the menu without choosing an app is not an error.
      await navigator.share({ title, url }).catch(() => {});
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked (insecure context or permission): nothing to do.
    }
  }

  return (
    <PillButton icon={copied ? "check" : "share"} onClick={share}>
      <span aria-live="polite">{copied ? "Link copied" : "Share"}</span>
    </PillButton>
  );
}
