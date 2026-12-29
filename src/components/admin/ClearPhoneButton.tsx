"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { clearUserPhone } from "@/app/admin/actions";
import { Icon } from "@/components/ui/Icon";

/**
 * "Clear mobile number" with an in-page confirm step (not `window.confirm`).
 * Clearing frees the number for its real owner to register with.
 */
export function ClearPhoneButton({ userId, phoneLabel }: { userId: string; phoneLabel: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  function clear() {
    setError("");
    startTransition(async () => {
      try {
        const result = await clearUserPhone(userId);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setConfirming(false);
        router.refresh();
      } catch {
        setError("Something went wrong. Please try again.");
      }
    });
  }

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="inline-flex items-center gap-gutter-xs rounded-full border border-outline-variant px-gutter-md py-gutter-sm font-label text-label-lg text-error hover:bg-error-container"
      >
        <Icon name="phone_disabled" className="text-title-md" />
        Clear mobile number
      </button>
    );
  }

  return (
    <div
      role="group"
      aria-label="Confirm clearing the mobile number"
      className="flex max-w-lg flex-col gap-gutter-sm rounded-md border border-error bg-error-container p-gutter-md"
    >
      <p className="font-body text-body-md text-on-error-container">
        Clear {phoneLabel}? The learner keeps their account and logs in with their email. The number becomes free for
        its real owner to register with.
      </p>
      <div className="flex gap-gutter-sm">
        <button
          type="button"
          disabled={pending}
          onClick={clear}
          className="rounded-full bg-error px-gutter-md py-gutter-sm font-label text-label-lg text-on-error disabled:opacity-60"
        >
          Clear it
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            setConfirming(false);
            setError("");
          }}
          className="rounded-full border border-outline-variant bg-surface px-gutter-md py-gutter-sm font-label text-label-lg text-on-surface disabled:opacity-60"
        >
          Cancel
        </button>
      </div>
      {error && (
        <p role="alert" className="font-body text-body-sm text-error">
          {error}
        </p>
      )}
    </div>
  );
}
