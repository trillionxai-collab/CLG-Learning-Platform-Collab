"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { startEmailVerification, verifyEmailCode } from "@/app/(learner)/actions";
import { useResendTimer } from "@/components/auth/ui";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { CodeField, FormButtons, FormError, formClass } from "./form";

/** The server waits for Supabase's own limit between emails; 30 s is a polite pause. */
const RESEND_SECONDS = 30;

/**
 * Asks someone to verify their email: a reminder box on the learner's pages,
 * or a tag and a link (`compact`) on the admin's profile. The button emails a
 * 6-digit code to the profile's email; the right code marks the email verified
 * and the page refreshes.
 */
export function VerifyEmail({ email, compact = false }: { email: string; compact?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const timer = useResendTimer(RESEND_SECONDS);

  async function send() {
    setError(null);
    setBusy(true);
    try {
      const result = await startEmailVerification();
      if (!result.ok) return setError(result.error);
      timer.restart();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  function openDialog() {
    setCode("");
    setOpen(true);
    void send();
  }

  async function confirm(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const result = await verifyEmailCode({ token: code });
      if (!result.ok) return setError(result.error);
      setOpen(false);
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {compact ? (
        <>
          <span className="shrink-0 rounded-full bg-surface-container px-gutter-xs py-0.5 font-label text-label-sm text-on-surface-variant">
            Unverified
          </span>
          <button
            type="button"
            onClick={openDialog}
            className="shrink-0 font-label text-label-md text-primary hover:underline"
          >
            Verify email
          </button>
        </>
      ) : (
        <div className="flex items-center gap-3 rounded-md bg-surface-container px-3 py-2.5 text-on-surface">
          <Icon name="mail" />
          <p className="min-w-0 flex-1 text-[13px] leading-5">Your email isn&apos;t verified yet</p>
          <button
            type="button"
            onClick={openDialog}
            className="tap shrink-0 rounded-full bg-primary px-gutter-md py-gutter-sm font-label text-label-lg text-on-primary hover:bg-on-primary-container"
          >
            Verify
          </button>
        </div>
      )}

      <Modal open={open} title="Verify your email" onClose={() => setOpen(false)}>
        <form onSubmit={confirm} className={formClass}>
          <p className="font-body text-body-md text-on-surface-variant">
            We emailed a 6-digit code to {email}. Enter it to verify your email.
          </p>
          <CodeField label="Email verification code" digits={6} value={code} onChange={setCode} />
          <FormError>{error}</FormError>
          <button
            type="button"
            onClick={() => void send()}
            disabled={timer.left > 0 || busy}
            className="w-fit font-label text-label-md text-primary hover:underline disabled:text-on-surface-variant disabled:no-underline"
          >
            {timer.left > 0 ? `Resend in ${timer.clock}` : "Resend code"}
          </button>
          <FormButtons
            submit={busy ? "Checking…" : "Verify email"}
            disabled={busy}
            back={{ label: "Cancel", onClick: () => setOpen(false) }}
          />
        </form>
      </Modal>
    </>
  );
}
