"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { startEmailVerification, verifyEmailCode } from "@/app/(learner)/actions";
import { useResendTimer } from "@/components/auth/ui";
import { Modal } from "@/components/ui/Modal";

const inputClass =
  "w-full rounded-sm border border-outline bg-surface px-gutter-md py-gutter-xs text-body-md text-on-surface focus:border-primary focus:outline-none";
const secondaryButton =
  "rounded-full bg-surface-container px-gutter-md py-gutter-xs font-label text-label-lg text-on-surface hover:bg-surface-container-high";
const primaryButton =
  "rounded-full bg-primary px-gutter-md py-gutter-xs font-label text-label-lg text-on-primary hover:bg-on-primary-container disabled:opacity-60";

/** The server waits for Supabase's own limit between emails; 30 s is a polite pause. */
const RESEND_SECONDS = 30;

/**
 * "Unverified" tag and a Verify email button on the profile page. The button
 * emails a 6-digit code to the profile's email; the right code marks the
 * email verified and the page refreshes.
 */
export function VerifyEmail({ email }: { email: string }) {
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
      <span className="shrink-0 rounded-full bg-surface-container px-gutter-xs py-0.5 font-label text-label-sm text-on-surface-variant">
        Unverified
      </span>
      <button type="button" onClick={openDialog} className="shrink-0 font-label text-label-md text-primary hover:underline">
        Verify email
      </button>

      <Modal open={open} title="Verify your email" onClose={() => setOpen(false)}>
        <form onSubmit={confirm} className="flex flex-col gap-gutter-md">
          <p className="font-body text-body-md text-on-surface-variant">
            We emailed a 6-digit code to {email}. Enter it to verify your email.
          </p>
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-on-surface">Email Verification Code</span>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
              className={`${inputClass} font-mono tracking-widest`}
            />
          </label>
          {error && (
            <p role="alert" className="font-body text-body-sm text-error">
              {error}
            </p>
          )}
          <div className="flex items-center justify-between gap-gutter-sm pt-gutter-xs">
            <button
              type="button"
              onClick={() => void send()}
              disabled={timer.left > 0 || busy}
              className="font-label text-label-md text-primary hover:underline disabled:text-on-surface-variant disabled:no-underline"
            >
              {timer.left > 0 ? `Resend in ${timer.clock}` : "Resend Code"}
            </button>
            <div className="flex items-center gap-gutter-sm">
              <button type="button" onClick={() => setOpen(false)} className={secondaryButton}>
                Cancel
              </button>
              <button type="submit" disabled={busy} className={primaryButton}>
                {busy ? "Checking…" : "Verify Email"}
              </button>
            </div>
          </div>
        </form>
      </Modal>
    </>
  );
}
