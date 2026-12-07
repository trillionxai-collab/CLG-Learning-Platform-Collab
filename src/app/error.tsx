"use client";

import { useEffect } from "react";
import { Icon } from "@/components/ui/Icon";

/**
 * Fallback for errors in any page or nested layout (the learner layout loads
 * the viewer, so it has to live above it, at the app root).
 */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex min-h-[60vh] flex-col items-center justify-center gap-gutter-md p-page-margin text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-error-container text-on-error-container">
        <Icon name="error" className="text-headline-lg" />
      </span>
      <div className="flex flex-col gap-gutter-xs">
        <h1 className="font-headline text-headline-md text-on-surface">Something went wrong</h1>
        <p className="font-body text-body-md text-on-surface-variant">
          We couldn&apos;t load this page. Please try again.
        </p>
      </div>
      <button
        type="button"
        onClick={() => retry()}
        className="rounded-full bg-primary px-gutter-lg py-gutter-sm font-label text-label-lg text-on-primary hover:bg-on-primary-container"
      >
        Try again
      </button>
    </main>
  );
}
