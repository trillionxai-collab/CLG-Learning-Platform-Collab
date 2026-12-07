"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";

/** "Save Certificate" prints the page (the print stylesheet keeps only the frame); "Share" copies its URL. */
export function CertificateActions() {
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
    <div className="flex flex-col gap-gutter-sm">
      <button
        type="button"
        onClick={() => window.print()}
        className="flex w-full items-center justify-center gap-gutter-xs rounded-full bg-primary px-gutter-md py-gutter-sm font-label text-label-lg text-on-primary hover:bg-on-primary-container"
      >
        <Icon name="workspace_premium" className="text-title-md" />
        Save Certificate
      </button>
      <button
        type="button"
        onClick={share}
        className="flex w-full items-center justify-center gap-gutter-xs rounded-full bg-surface-container px-gutter-md py-gutter-sm font-label text-label-lg text-on-surface hover:bg-surface-container-high"
      >
        <Icon name={copied ? "check" : "share"} className="text-title-md" />
        <span aria-live="polite">{copied ? "Link copied" : "Share Certificate"}</span>
      </button>
    </div>
  );
}
